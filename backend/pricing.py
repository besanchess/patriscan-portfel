import asyncio
import re
from datetime import date, timedelta
from typing import Optional
import httpx
import yfinance as yf


async def get_cdi_daily() -> float:
    url = "https://api.bcb.gov.br/dados/serie/bcdata.sgs.11/dados/ultimos/1?formato=json"
    try:
        async with httpx.AsyncClient(timeout=8) as client:
            r = await client.get(url)
            data = r.json()
            # série 11 do Bacen — taxa diária em % ao dia (ex: 0.046074 ≈ 12.25% a.a.)
            cdi_diario = float(data[0]["valor"])
            return cdi_diario
    except Exception:
        return 0.046074  # fallback conservador caso a API do Bacen esteja indisponível


async def get_selic_daily() -> float:
    url = "https://api.bcb.gov.br/dados/serie/bcdata.sgs.11/dados/ultimos/1?formato=json"
    try:
        async with httpx.AsyncClient(timeout=8) as client:
            r = await client.get(url)
            data = r.json()
            return float(data[0]["valor"])
    except Exception:
        return 0.046074


def get_yahoo_ticker(asset_name: str) -> Optional[str]:
    match = re.search(r'\b([A-Z]{4}\d{1,2})\b', asset_name.upper())
    if match:
        return match.group(1) + ".SA"  # Yahoo Finance exige sufixo .SA para tickers da B3
    return None


async def get_quote_yahoo(ticker_sa: str) -> dict:
    try:
        loop = asyncio.get_event_loop()
        info = await loop.run_in_executor(None, lambda: yf.Ticker(ticker_sa).fast_info)
        current    = float(info.last_price or 0)
        prev_close = float(info.previous_close or 0)
        change_pct = ((current - prev_close) / prev_close * 100) if prev_close else 0
        change_abs = current - prev_close
        return {
            "current_price": current,
            "prev_close":    prev_close,
            "change_pct":    round(change_pct, 2),
            "change_abs":    round(change_abs, 4),
            "source":        "Yahoo Finance (B3 ~15min delay)"
        }
    except Exception:
        return {}


async def get_fund_quote(cnpj_or_name: str) -> dict:
    try:
        ref_date = (date.today() - timedelta(days=1)).strftime("%Y-%m-%d")
        url = f"https://dados.cvm.gov.br/api/fundos/inf_diario_fi/informes?&reference_date_gte={ref_date}&limit=10"

        cnpj_clean = re.sub(r'\D', '', cnpj_or_name)
        if len(cnpj_clean) == 14:
            url += f"&cnpj_fundo={cnpj_clean}"

        async with httpx.AsyncClient(timeout=10) as client:
            r    = await client.get(url)
            data = r.json()
            if data and "results" in data and data["results"]:
                item = data["results"][0]
                return {
                    "current_price": float(item.get("vl_quota", 0)),
                    "change_pct":    float(item.get("captc_dia", 0)),
                    "source":        "CVM"
                }
    except Exception:
        pass
    return {}


async def get_tesouro_price(asset_name: str) -> dict:
    try:
        url = "https://www.tesourodireto.com.br/json/br/com/b3/tesourodireto/service/api/treasurybondsfile.json"
        async with httpx.AsyncClient(timeout=10) as client:
            r     = await client.get(url)
            data  = r.json()
            bonds = data.get("response", {}).get("TrsrBdTradgList", [])
            name_upper = asset_name.upper()
            for bond in bonds:
                bond_name = bond.get("TrsrBd", {}).get("nm", "").upper()
                if any(word in bond_name for word in name_upper.split() if len(word) > 3):
                    buy_price    = float(bond.get("TrsrBd", {}).get("untrInvstmtVal", 0))
                    sell_price   = float(bond.get("TrsrBd", {}).get("untrRedVal", 0))
                    annual_yield = float(bond.get("TrsrBd", {}).get("anulInvstmtRate", 0))
                    return {
                        "current_price": buy_price,
                        "sell_price":    sell_price,
                        "annual_yield":  annual_yield,
                        "source":        "Tesouro Direto"
                    }
    except Exception:
        pass
    return {}


def calc_fixed_income_return(
    rate_pct_cdi: float,
    cdi_daily: float,
    days_held: int,
    is_ipca: bool = False,
    ipca_annual: float = 4.5
) -> dict:
    daily_rate = (rate_pct_cdi / 100) * cdi_daily
    if is_ipca:
        # converte IPCA anual para diário usando 252 dias úteis
        ipca_daily  = ((1 + ipca_annual / 100) ** (1 / 252) - 1) * 100
        daily_rate += ipca_daily

    accumulated = ((1 + daily_rate / 100) ** days_held - 1) * 100
    return {
        "change_pct_day":  round(daily_rate, 4),
        "accumulated_pct": round(accumulated, 2),
        "source":          "Cálculo CDI (Bacen)"
    }


def classify_asset(asset_name: str, asset_type: str) -> str:
    name_upper = asset_name.upper()

    if "TESOURO" in name_upper:
        return "tesouro"
    if asset_type in ["FII"]:
        return "equity"  # FIIs têm ticker B3, tratados igual a ações
    if asset_type in ["Renda Variável"]:
        return "equity"
    if asset_type in ["Fundo"]:
        return "fund"
    if asset_type in ["Renda Fixa"]:
        if "IPCA" in name_upper:
            return "fixed_ipca"
        if "SELIC" in name_upper:
            return "fixed_selic"
        return "fixed_cdi"
    if asset_type in ["Previdência"]:
        return "fund"
    if asset_type in ["Cripto"]:
        return "crypto"
    return "unknown"


async def enrich_positions(positions: list, cdi_daily: float = None) -> list:
    if cdi_daily is None:
        cdi_daily = await get_cdi_daily()

    today    = date.today()
    enriched = []

    tasks   = [_enrich_one(pos, cdi_daily, today) for pos in positions]
    results = await asyncio.gather(*tasks, return_exceptions=True)

    for pos, result in zip(positions, results):
        if isinstance(result, Exception):
            enriched.append({**pos, "pricing": {"error": str(result)}})
        else:
            enriched.append(result)

    return enriched


async def _enrich_one(pos: dict, cdi_daily: float, today: date) -> dict:
    asset_name      = pos.get("asset", "")
    asset_type      = pos.get("type", "")
    entry_price     = pos.get("unit_price", 0)
    quantity        = pos.get("quantity", 1)
    entry_date_str  = pos.get("entry_date")

    days_held = 0
    if entry_date_str:
        try:
            entry_date = date.fromisoformat(entry_date_str)
            days_held  = (today - entry_date).days
        except Exception:
            days_held = 30

    kind    = classify_asset(asset_name, asset_type)
    pricing = {"source": "N/A", "change_pct_day": 0, "accumulated_pct": 0}

    if kind == "equity":
        ticker      = get_yahoo_ticker(asset_name)
        entry_total = pos.get("total", entry_price * quantity)
        if ticker:
            quote = await get_quote_yahoo(ticker)
            if quote and quote.get("current_price"):
                current_price   = quote["current_price"]
                change_pct_day  = quote["change_pct"]
                current_total   = current_price * quantity
                day_gain        = quote.get("change_abs", 0) * quantity
                accumulated_pct = ((current_price - entry_price) / entry_price * 100) if entry_price else 0
                pricing = {
                    "current_price":   round(current_price, 2),
                    "current_total":   round(current_total, 2),
                    "change_pct_day":  round(change_pct_day, 2),
                    "change_abs_day":  round(day_gain, 2),
                    "accumulated_pct": round(accumulated_pct, 2),
                    "accumulated_abs": round(current_total - entry_total, 2),
                    "source":          quote.get("source", "Yahoo Finance"),
                    "days_held":       days_held
                }
                return {**pos, "pricing": pricing}

        # ticker não identificado ou cotação indisponível
        pricing = {
            "current_total":   entry_total,
            "change_pct_day":  0,
            "change_abs_day":  0,
            "accumulated_pct": 0,
            "accumulated_abs": 0,
            "source":          "Sem cotação",
            "days_held":       days_held
        }

    elif kind == "tesouro":
        td          = await get_tesouro_price(asset_name)
        entry_total = pos.get("total", entry_price * quantity)
        if td and td.get("current_price"):
            current_price   = td["current_price"]
            accumulated_pct = ((current_price - entry_price) / entry_price * 100) if entry_price else 0
            annual_yield    = td.get("annual_yield", 0)
            daily_yield     = ((1 + annual_yield / 100) ** (1 / 252) - 1) * 100
            current_total   = current_price * quantity
            pricing = {
                "current_price":   round(current_price, 2),
                "current_total":   round(current_total, 2),
                "change_pct_day":  round(daily_yield, 4),
                "change_abs_day":  round(daily_yield / 100 * entry_total, 2),
                "accumulated_pct": round(accumulated_pct, 2),
                "accumulated_abs": round(current_total - entry_total, 2),
                "annual_yield":    annual_yield,
                "source":          "Tesouro Direto",
                "days_held":       days_held
            }
        else:
            # API do Tesouro indisponível — usa CDI como proxy
            is_ipca       = "IPCA" in asset_name.upper()
            ret           = calc_fixed_income_return(100.0, cdi_daily, max(days_held, 1), is_ipca)
            acc_gain      = ret["accumulated_pct"] / 100 * entry_total
            current_total = entry_total + acc_gain
            pricing = {
                "current_total":   round(current_total, 2),
                "change_pct_day":  ret["change_pct_day"],
                "change_abs_day":  round(ret["change_pct_day"] / 100 * entry_total, 2),
                "accumulated_pct": ret["accumulated_pct"],
                "accumulated_abs": round(acc_gain, 2),
                "source":          "Est. Tesouro (CDI proxy)",
                "days_held":       days_held
            }

    elif kind in ("fixed_cdi", "fixed_selic", "fixed_ipca"):
        cdi_pct = 100.0
        # extrai o percentual do CDI do nome quando disponível (ex: "CDB 120% CDI")
        match = re.search(r'(\d{2,3}(?:\.\d+)?)\s*%\s*(?:do\s+)?CDI', asset_name, re.IGNORECASE)
        if match:
            cdi_pct = float(match.group(1))

        is_ipca       = kind == "fixed_ipca"
        ret           = calc_fixed_income_return(cdi_pct, cdi_daily, max(days_held, 1), is_ipca)
        entry_total   = pos.get("total", entry_price * quantity)
        acc_gain      = ret["accumulated_pct"] / 100 * entry_total
        current_total = entry_total + acc_gain
        day_gain      = ret["change_pct_day"] / 100 * entry_total
        pricing = {
            "current_total":   round(current_total, 2),
            "change_pct_day":  ret["change_pct_day"],
            "change_abs_day":  round(day_gain, 2),
            "accumulated_pct": ret["accumulated_pct"],
            "accumulated_abs": round(acc_gain, 2),
            "cdi_pct":         cdi_pct,
            "source":          ret["source"],
            "days_held":       days_held
        }

    elif kind == "fund":
        # sem API confiável de cotas por nome — CDI 100% como estimativa de rentabilidade
        ret           = calc_fixed_income_return(100.0, cdi_daily, max(days_held, 1))
        entry_total   = pos.get("total", entry_price * quantity)
        acc_gain      = ret["accumulated_pct"] / 100 * entry_total
        current_total = entry_total + acc_gain
        day_gain      = ret["change_pct_day"] / 100 * entry_total
        pricing = {
            "current_total":   round(current_total, 2),
            "change_pct_day":  ret["change_pct_day"],
            "change_abs_day":  round(day_gain, 2),
            "accumulated_pct": ret["accumulated_pct"],
            "accumulated_abs": round(acc_gain, 2),
            "source":          "Estimativa CDI (Bacen)",
            "days_held":       days_held
        }

    return {**pos, "pricing": pricing}
