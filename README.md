# PatriScan 🔍

> Consolidação patrimonial inteligente via IA — desenvolvido para a **Portfel** (Hackathon Escola de Engenharia Mackenzie 2026)

O PatriScan resolve um gargalo real da Portfel: consultores que gerenciam clientes em instituições sem integração direta precisavam boletagem manual — **4 a 6 horas por semana**, posição por posição. Com o PatriScan, esse processo cai para menos de 30 minutos: o consultor faz upload do extrato em PDF, a IA extrai tudo, ele revisa e confirma.

---

## Stack

| Camada | Tecnologia |
|---|---|
| Frontend | React 18 + Vite + Tailwind CSS + React Router v6 |
| Gráficos | Recharts |
| Backend | Python 3.13 + FastAPI + Pydantic |
| Banco de dados | Supabase (Auth, RLS, Storage) |
| IA / Extração PDF | Claude API — `claude-opus-4-6` (Anthropic) |
| Descriptografia PDF | pypdf |
| Agendamento | APScheduler |

---

## Funcionalidades implementadas

Documentação técnica completa no QR Code disponibilizado no GitHub. (`PatriScan_QRCode.png`)

### 🔐 Autenticação multi-consultor
Supabase Auth com JWT e refresh automático. Row Level Security (RLS) garante isolamento total entre consultores — cada um acessa exclusivamente seus próprios clientes e dados.

### 📄 ScanPDF — Extração automática de extratos
Upload de PDF → descriptografia automática (quando protegido por senha, usa os 6 primeiros dígitos do CPF, padrão das principais instituições brasileiras) → extração via Claude API.

A IA retorna: ativo, tipo, instituição, quantidade, preço unitário, valor total, data de aplicação (quando presente). Cada campo recebe um **score de confiança de 0–100%** — campos abaixo de 85% são destacados para revisão.

Suporta PDFs nativos e digitalizados. O arquivo original fica armazenado no Supabase Storage com histórico por cliente.

**Ativos suportados:**
- Renda Fixa: CDB, LCI, LCA, Debêntures, Tesouro Direto, CRI, CRA
- Renda Variável: Ações, BDRs, ETFs, FIIs
- Fundos: FIC, FIM, Fundos de Ações, Multimercado
- Previdência: PGBL, VGBL
- Estruturados: COE
- Offshore e Cripto

### ✏️ Revisão com edição inline
Antes de confirmar, o consultor revisa numa tabela editável. Pode corrigir qualquer campo, adicionar posições que não estavam no extrato ou remover incorretas. Badge **IA ✓** indica campos preenchidos automaticamente.

### 🔀 Mesclagem inteligente de extratos
Novo extrato para cliente com posições existentes não sobrescreve tudo — o sistema mescla:

| Cenário | Comportamento |
|---|---|
| Ativo já existente (mesmo ativo + instituição) | Atualiza quantidade, preço e valor; preserva data de aplicação original |
| Ativo novo no extrato | Adiciona à carteira sem remover o que já estava |
| Ativo ausente no novo extrato | Mantido intacto |

### 📊 PatriView — Painel consolidado
Visão unificada de todos os clientes:
- KPIs globais: AUM total (entrada e mercado atual), ganho total, número de instituições e posições
- Gráfico de pizza por classe de ativo
- Gráfico de barras por cliente (valor atual de mercado)
- Seletor de cliente com % de alocação por posição
- Exportação CSV formatada para Excel (pt-BR)

### 📈 Rentabilidade em tempo quase real

| Tipo de ativo | Fonte |
|---|---|
| Ações, ETFs, FIIs (B3) | Yahoo Finance (~15min delay) |
| Tesouro Direto | API oficial do Tesouro Nacional |
| Renda Fixa (CDB, LCI, LCA) | CDI diário via API do Banco Central (série 11) |
| Fundos / Previdência | Proxy CDI 100% |

Calcula por posição: valor atual, ganho do dia, variação % do dia, ganho total e retorno % total desde a entrada.

### ⏰ Atualização automática diária
Job APScheduler roda todos os dias às **18h30 BRT** (após fechamento da B3). Processa clientes em lotes de 5 para respeitar rate limits das APIs externas. Salva `total_current`, `total_gain_abs` e `total_gain_pct` no banco. Também é possível forçar atualização manual a qualquer momento pelo botão na aba de Clientes.

### 👥 Gestão de clientes
Listagem com valor de entrada vs. valor atual de mercado, badge de ganho/perda em verde/vermelho, barra de alocação por classe de ativo e exclusão com modal de confirmação.

---

## Como rodar localmente

### Pré-requisitos
- Python 3.13+
- Node.js 18+
- Conta no [Supabase](https://supabase.com)
- Chave de API da [Anthropic](https://console.anthropic.com)

### Backend

```bash
cd backend
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\Scripts\activate
pip install -r requirements.txt
```

Crie o arquivo `backend/.env`:

```env
ANTHROPIC_API_KEY=your_anthropic_api_key
SUPABASE_URL=your_supabase_url
SUPABASE_ANON_KEY=your_supabase_anon_key
SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key
```

```bash
uvicorn main:app --reload
```

### Frontend

```bash
cd frontend
npm install
npm run dev
```

Crie o arquivo `frontend/.env`:

```env
VITE_SUPABASE_URL=your_supabase_url
VITE_SUPABASE_ANON_KEY=your_anon_key
VITE_API_URL=http://localhost:8000
```

### Banco de dados

Execute o schema no Supabase SQL Editor:

```bash
# Cole o conteúdo de supabase_schema.sql no SQL Editor do seu projeto
```

---

## Estrutura do projeto

```
patriscan/
├── backend/
│   ├── main.py           # FastAPI app + endpoints
│   ├── pricing.py        # Cotações (Yahoo Finance, Tesouro, Bacen)
│   ├── scheduler.py      # APScheduler — job diário 18h30 BRT
│   └── requirements.txt
├── frontend/
│   └── src/
│       ├── pages/
│       │   ├── LoginPage.jsx
│       │   ├── ClientsPage.jsx
│       │   ├── UploadPage.jsx
│       │   ├── ReviewPage.jsx
│       │   ├── DashboardPage.jsx
│       │   └── RentabilidadePage.jsx
│       ├── lib/
│       │   ├── api.js
│       │   ├── auth.js
│       │   └── store.jsx
│       └── components/
│           └── Layout.jsx
└── supabase_schema.sql
```

---

## Contexto

Desenvolvido em tempo recorde durante o **Hackathon Portfel 2026** — Escola de Engenharia Mackenzie. A arquitetura foi desenhada para ser stateless e horizontalmente escalável: backend FastAPI sem estado, isolamento por tenant via RLS no Supabase, e módulo de pricing extensível para novas fontes de dados sem alteração da API.

---

*PatriScan — Patrimônio inteligente. Consultoria que escala.*
