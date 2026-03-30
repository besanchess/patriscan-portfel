import os
import io
import json
import base64
from datetime import date
from typing import List, Optional

from fastapi import FastAPI, File, UploadFile, Form, HTTPException, Depends, Header
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from dotenv import load_dotenv
import anthropic
from pypdf import PdfReader, PdfWriter
from supabase import create_client, Client
from pricing import enrich_positions, get_cdi_daily
import pricing as pricing_module
from scheduler import init_scheduler

load_dotenv()

anthropic_client = anthropic.Anthropic(api_key=os.getenv("ANTHROPIC_API_KEY", ""))

supabase: Client = create_client(
    os.getenv("SUPABASE_URL", ""),
    os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")
)

app = FastAPI(title="PatriScan API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:4173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.on_event("startup")
async def startup():
    init_scheduler(supabase, pricing_module)

@app.on_event("shutdown")
async def shutdown():
    from scheduler import scheduler
    if scheduler.running:
        scheduler.shutdown()


async def get_current_user(authorization: str = Header(None)) -> dict:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(401, "Token de autenticação ausente.")

    token = authorization.split(" ")[1]
    try:
        # precisa ser anon_key aqui — service_role bypassa a validação do JWT
        anon_client = create_client(
            os.getenv("SUPABASE_URL", ""),
            os.getenv("SUPABASE_ANON_KEY", "")
        )
        response = anon_client.auth.get_user(token)
        if not response or not response.user:
            raise HTTPException(401, "Token inválido ou expirado.")
        return {"id": response.user.id, "email": response.user.email}
    except Exception:
        raise HTTPException(401, "Token inválido ou expirado.")


class Position(BaseModel):
    id: int
    asset: str
    type: str
    institution: str
    quantity: float
    unit_price: float
    total: float
    confidence: float
    entry_date: Optional[str] = None

class ConfirmRequest(BaseModel):
    client_name: str
    client_cpf: Optional[str] = None
    positions: List[Position]
    pdf_path: Optional[str] = None
    reference_date: Optional[str] = None

class LoginRequest(BaseModel):
    email: str
    password: str

class SignupRequest(BaseModel):
    email: str
    password: str
    full_name: str


EXTRACTION_PROMPT = """
Você é um especialista em análise de extratos de investimentos brasileiros.
Analise o documento fornecido e extraia TODAS as posições de investimento.

Retorne APENAS um JSON válido (sem texto adicional, sem markdown), no seguinte formato:
{
  "institution": "Nome da instituição financeira",
  "reference_date": "YYYY-MM-DD",
  "positions": [
    {
      "id": 1,
      "asset": "Nome completo do ativo",
      "type": "Renda Fixa | Renda Variável | Fundo | FII | Previdência | Cripto | Estruturado | Offshore",
      "institution": "Nome da instituição",
      "quantity": 0.0,
      "unit_price": 0.0,
      "total": 0.0,
      "confidence": 0.95,
      "entry_date": "YYYY-MM-DD ou null"
    }
  ]
}

Regras:
- "confidence" é sua confiança na extração desse campo (0.0 a 1.0)
- Se não encontrar quantidade ou preço unitário, use 1 e o valor total
- "type" deve ser uma das categorias listadas
- Inclua TODAS as posições, mesmo as com baixa confiança
- Use ponto como separador decimal
- Valores em Reais (BRL)
- "entry_date": procure ativamente no extrato por datas de aplicação, compra, emissão ou início de cada posição.
  Exemplos de campos que indicam isso: "Data de aplicação", "Data de compra", "Data de emissão", "Aplicado em", "Início", "Data de aquisição".
  Se encontrar para uma posição, preencha no formato YYYY-MM-DD. Se não encontrar, use null.
  NÃO confunda a data de referência do extrato (data do relatório) com a data de aplicação de cada posição.
"""


def decrypt_pdf(content: bytes, password: str) -> bytes:
    # a maioria das corretoras usa os 6 primeiros dígitos do CPF como senha
    reader = PdfReader(io.BytesIO(content))
    if not reader.is_encrypted:
        return content
    result = reader.decrypt(password)
    if result == 0:
        raise HTTPException(400, "Senha do PDF incorreta. Verifique os 6 primeiros dígitos do CPF.")
    writer = PdfWriter()
    for page in reader.pages:
        writer.add_page(page)
    out = io.BytesIO()
    writer.write(out)
    return out.getvalue()


def upload_pdf_to_storage(content: bytes, filename: str, consultant_id: str) -> str:
    path = f"{consultant_id}/{filename}"
    try:
        supabase.storage.from_("extratos").upload(
            path,
            content,
            {"content-type": "application/pdf", "upsert": "true"}
        )
        return path
    except Exception as e:
        print(f"[WARN] Upload PDF falhou: {e}")
        return ""


def compute_by_class(positions: List[Position]):
    totals: dict = {}
    grand = sum(p.total for p in positions)
    for p in positions:
        totals[p.type] = totals.get(p.type, 0) + p.total
    return [
        {"name": k, "value": v, "pct": (v / grand * 100) if grand else 0}
        for k, v in totals.items()
    ]

def _compute_by_class_raw(positions: list):
    # variante que aceita list[dict] direto do Supabase
    totals: dict = {}
    grand = sum(p["total"] for p in positions)
    for p in positions:
        t = p.get("type", "Outro")
        totals[t] = totals.get(t, 0) + p["total"]
    return [
        {"name": k, "value": v, "pct": (v / grand * 100) if grand else 0}
        for k, v in totals.items()
    ]


@app.get("/api/health")
def health():
    return {"status": "ok", "version": "1.0.0"}


@app.post("/api/auth/signup")
def signup(req: SignupRequest):
    try:
        res = supabase.auth.sign_up({
            "email": req.email,
            "password": req.password,
            "options": {"data": {"full_name": req.full_name}}
        })
        if not res.user:
            raise HTTPException(400, "Erro ao criar conta.")
        return {"message": "Conta criada. Verifique seu e-mail para confirmar.", "user_id": res.user.id}
    except Exception as e:
        raise HTTPException(400, str(e))


@app.post("/api/auth/login")
def login(req: LoginRequest):
    try:
        res = supabase.auth.sign_in_with_password({"email": req.email, "password": req.password})
        if not res.user or not res.session:
            raise HTTPException(401, "Email ou senha incorretos.")
        return {
            "access_token":  res.session.access_token,
            "refresh_token": res.session.refresh_token,
            "user": {
                "id":        res.user.id,
                "email":     res.user.email,
                "full_name": res.user.user_metadata.get("full_name", "")
            }
        }
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(401, "Email ou senha incorretos.")


@app.post("/api/auth/refresh")
def refresh_token(body: dict):
    refresh = body.get("refresh_token")
    if not refresh:
        raise HTTPException(400, "refresh_token ausente.")
    try:
        res = supabase.auth.refresh_session(refresh)
        if not res.session:
            raise HTTPException(401, "Sessão expirada. Faça login novamente.")
        return {
            "access_token":  res.session.access_token,
            "refresh_token": res.session.refresh_token,
            "user": {
                "id":        res.user.id,
                "email":     res.user.email,
                "full_name": res.user.user_metadata.get("full_name", "")
            }
        }
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(401, "Sessão expirada. Faça login novamente.")


@app.post("/api/auth/logout")
def logout(user=Depends(get_current_user)):
    supabase.auth.sign_out()
    return {"message": "Logout realizado."}


@app.post("/api/extract")
async def extract(
    file: UploadFile = File(...),
    client_name: str = Form(...),
    cpf_prefix: str = Form(default=""),
    user=Depends(get_current_user)
):
    if not file.filename.lower().endswith(".pdf"):
        raise HTTPException(400, "Apenas arquivos PDF são aceitos.")

    content = await file.read()
    content = decrypt_pdf(content, cpf_prefix)

    # upload não bloqueia a extração — se falhar, continua normalmente
    pdf_path = upload_pdf_to_storage(content, file.filename, user["id"])

    try:
        supabase.table("extratos").insert({
            "consultant_id": user["id"],
            "client_name": client_name,
            "filename": file.filename,
            "storage_path": pdf_path,
            "status": "processing"
        }).execute()
    except Exception as e:
        print(f"[WARN] Falha ao registrar extrato: {e}")

    try:
        pdf_b64 = base64.standard_b64encode(content).decode("utf-8")
        message = anthropic_client.messages.create(
            model="claude-opus-4-6",
            max_tokens=4096,
            messages=[{
                "role": "user",
                "content": [
                    {"type": "document", "source": {"type": "base64", "media_type": "application/pdf", "data": pdf_b64}},
                    {"type": "text", "text": EXTRACTION_PROMPT}
                ]
            }]
        )

        raw = message.content[0].text.strip()
        # o modelo às vezes envolve o JSON em bloco markdown
        if raw.startswith("```"):
            raw = raw.split("```")[1]
            if raw.startswith("json"):
                raw = raw[4:]

        data = json.loads(raw)
        data["client_name"] = client_name
        data["pdf_path"] = pdf_path
        return data

    except json.JSONDecodeError as e:
        raise HTTPException(500, f"Erro ao parsear resposta da IA: {str(e)}")
    except anthropic.APIError as e:
        raise HTTPException(500, f"Erro na API Anthropic: {str(e)}")
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(500, f"Erro interno: {str(e)}")


@app.post("/api/confirm")
def confirm(req: ConfirmRequest, user=Depends(get_current_user)):
    try:
        client_res = supabase.table("clients").upsert({
            "consultant_id": user["id"],
            "name":          req.client_name,
            "cpf_prefix":    req.client_cpf or "",
            "last_update":   date.today().isoformat(),
        }, on_conflict="consultant_id,name").execute()

        client_id = client_res.data[0]["id"]

        existing_res = supabase.table("positions") \
            .select("*") \
            .eq("client_id", client_id) \
            .execute()
        existing = existing_res.data or []

        # chave de merge em lowercase para não criar duplicatas por diferença de capitalização
        existing_index = {
            (e["asset"].strip().lower(), e["institution"].strip().lower()): e
            for e in existing
        }

        to_insert = []
        to_update = []

        for p in req.positions:
            row = p.model_dump()
            row.pop("id", None)

            if not row.get("entry_date") and req.reference_date:
                row["entry_date"] = req.reference_date

            key = (row["asset"].strip().lower(), row["institution"].strip().lower())

            if key in existing_index:
                existing_id = existing_index[key]["id"]
                to_update.append((existing_id, {
                    "quantity":   row["quantity"],
                    "unit_price": row["unit_price"],
                    "total":      row["total"],
                    "confidence": row["confidence"],
                    # preserva a entry_date antiga se o novo extrato não trouxer uma
                    **({"entry_date": row["entry_date"]}
                       if row.get("entry_date") and not existing_index[key].get("entry_date")
                       else {})
                }))
            else:
                row["client_id"]     = client_id
                row["consultant_id"] = user["id"]
                to_insert.append(row)

        for pos_uuid, patch in to_update:
            supabase.table("positions").update(patch).eq("id", pos_uuid).execute()

        if to_insert:
            supabase.table("positions").insert(to_insert).execute()

        # recalcula o total a partir de TODAS as posições para não perder as anteriores
        all_res = supabase.table("positions") \
            .select("total, institution, type") \
            .eq("client_id", client_id) \
            .execute()
        all_positions = all_res.data or []

        grand_total  = sum(p["total"] for p in all_positions)
        institutions = list(set(p["institution"] for p in all_positions))
        by_class     = _compute_by_class_raw(all_positions)

        supabase.table("clients").update({
            "total":        grand_total,
            "institutions": len(institutions),
            "by_class":     by_class,
            "last_update":  date.today().isoformat(),
        }).eq("id", client_id).execute()

        if req.pdf_path:
            supabase.table("extratos") \
                .update({"status": "confirmed"}) \
                .eq("storage_path", req.pdf_path) \
                .execute()

        return {
            "success":    True,
            "client_id":  client_id,
            "total":      grand_total,
            "added":      len(to_insert),
            "updated":    len(to_update),
        }

    except HTTPException:
        raise
    except Exception as e:
        print(f"[ERROR] confirm: {e}")
        raise HTTPException(500, f"Erro ao salvar no banco: {str(e)}")


@app.get("/api/clients")
def list_clients(user=Depends(get_current_user)):
    try:
        res = supabase.table("clients").select("*, positions(*)").eq("consultant_id", user["id"]).order("name").execute()
        return res.data
    except Exception as e:
        raise HTTPException(500, f"Erro ao buscar clientes: {str(e)}")


@app.get("/api/clients/{client_id}")
def get_client(client_id: str, user=Depends(get_current_user)):
    try:
        res = supabase.table("clients").select("*, positions(*)").eq("id", client_id).eq("consultant_id", user["id"]).single().execute()
        if not res.data:
            raise HTTPException(404, "Cliente não encontrado.")
        return res.data
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(500, str(e))


@app.delete("/api/clients/{client_id}")
def delete_client(client_id: str, user=Depends(get_current_user)):
    try:
        supabase.table("positions").delete().eq("client_id", client_id).eq("consultant_id", user["id"]).execute()
        supabase.table("clients").delete().eq("id", client_id).eq("consultant_id", user["id"]).execute()
        return {"success": True}
    except Exception as e:
        raise HTTPException(500, str(e))


@app.get("/api/clients/{client_id}/pricing")
async def get_client_pricing(client_id: str, user=Depends(get_current_user)):
    try:
        res = supabase.table("clients") \
            .select("*, positions(*)") \
            .eq("id", client_id) \
            .eq("consultant_id", user["id"]) \
            .single() \
            .execute()

        if not res.data:
            raise HTTPException(404, "Cliente não encontrado.")

        client_data = res.data
        positions   = client_data.get("positions", [])

        if not positions:
            return {**client_data, "positions_enriched": [], "summary": {}}

        cdi_daily = await get_cdi_daily()
        enriched  = await enrich_positions(positions, cdi_daily)

        total_current  = sum(p.get("pricing", {}).get("current_total", p.get("total", 0)) for p in enriched)
        total_entry    = sum(p.get("total", 0) for p in enriched)
        total_day_gain = sum(p.get("pricing", {}).get("change_abs_day", 0) for p in enriched)
        total_acc_gain = sum(p.get("pricing", {}).get("accumulated_abs", 0) for p in enriched)
        total_day_pct  = (total_day_gain / total_entry * 100) if total_entry else 0
        total_acc_pct  = (total_acc_gain / total_entry * 100) if total_entry else 0

        summary = {
            "total_entry":    round(total_entry, 2),
            "total_current":  round(total_current, 2),
            "day_gain_abs":   round(total_day_gain, 2),
            "day_gain_pct":   round(total_day_pct, 4),
            "acc_gain_abs":   round(total_acc_gain, 2),
            "acc_gain_pct":   round(total_acc_pct, 2),
            "cdi_daily":      round(cdi_daily, 6),
        }

        return {
            **client_data,
            "positions_enriched": enriched,
            "summary": summary
        }

    except HTTPException:
        raise
    except Exception as e:
        print(f"[ERROR] pricing: {e}")
        raise HTTPException(500, f"Erro ao buscar rentabilidade: {str(e)}")


@app.get("/api/pricing/cdi")
async def get_cdi(user=Depends(get_current_user)):
    try:
        cdi_daily  = await get_cdi_daily()
        cdi_annual = ((1 + cdi_daily / 100) ** 252 - 1) * 100
        return {"cdi_daily": round(cdi_daily, 6), "cdi_annual": round(cdi_annual, 2)}
    except Exception as e:
        raise HTTPException(500, str(e))


@app.post("/api/pricing/update-now")
async def force_pricing_update(user=Depends(get_current_user)):
    try:
        from scheduler import _run_pricing_update
        res = supabase.table("clients").select("id, name, total").eq("consultant_id", user["id"]).execute()
        clients = res.data or []
        if not clients:
            return {"message": "Nenhum cliente para atualizar.", "updated": 0}

        cdi_daily = await get_cdi_daily()
        now_utc   = __import__('datetime').datetime.now(__import__('datetime').timezone.utc).isoformat()

        from scheduler import _update_client
        tasks = [_update_client(supabase, pricing_module, c, cdi_daily, now_utc) for c in clients]
        await __import__('asyncio').gather(*tasks, return_exceptions=True)

        return {"message": f"{len(clients)} cliente(s) atualizados.", "updated": len(clients)}
    except Exception as e:
        raise HTTPException(500, str(e))


@app.get("/api/extratos")
def list_extratos(user=Depends(get_current_user)):
    try:
        res = supabase.table("extratos").select("*").eq("consultant_id", user["id"]).order("created_at", desc=True).execute()
        return res.data
    except Exception as e:
        raise HTTPException(500, str(e))
