import asyncio
from datetime import datetime, timezone
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from apscheduler.triggers.cron import CronTrigger

scheduler = AsyncIOScheduler(timezone="America/Sao_Paulo")


def init_scheduler(supabase_client, pricing_module):
    async def update_all_clients():
        print(f"[SCHEDULER] Iniciando atualização de preços — {datetime.now()}")
        try:
            await _run_pricing_update(supabase_client, pricing_module)
            print(f"[SCHEDULER] Atualização concluída — {datetime.now()}")
        except Exception as e:
            print(f"[SCHEDULER] Erro na atualização: {e}")

    # 18h30 BRT — 1h30 após o fechamento da B3 para garantir cotações finais do dia
    scheduler.add_job(
        update_all_clients,
        CronTrigger(hour=18, minute=30, timezone="America/Sao_Paulo"),
        id="daily_pricing",
        replace_existing=True,
        misfire_grace_time=3600  # reexecuta em até 1h se o servidor ficou offline durante o horário
    )

    scheduler.start()
    print("[SCHEDULER] Iniciado — atualização diária às 18h30 BRT")
    return scheduler


async def _run_pricing_update(supabase, pricing):
    res     = supabase.table("clients").select("id, name, total, consultant_id").execute()
    clients = res.data or []

    if not clients:
        print("[SCHEDULER] Nenhum cliente encontrado.")
        return

    cdi_daily = await pricing.get_cdi_daily()
    now_utc   = datetime.now(timezone.utc).isoformat()

    print(f"[SCHEDULER] Atualizando {len(clients)} clientes... CDI diário: {cdi_daily:.6f}%")

    # lotes de 5 para não estourar o rate limit do Yahoo Finance
    batch_size = 5
    for i in range(0, len(clients), batch_size):
        batch = clients[i:i + batch_size]
        tasks = [_update_client(supabase, pricing, c, cdi_daily, now_utc) for c in batch]
        await asyncio.gather(*tasks, return_exceptions=True)

        if i + batch_size < len(clients):
            await asyncio.sleep(2)


async def _update_client(supabase, pricing, client, cdi_daily, now_utc):
    try:
        pos_res   = supabase.table("positions").select("*").eq("client_id", client["id"]).execute()
        positions = pos_res.data or []

        if not positions:
            return

        enriched = await pricing.enrich_positions(positions, cdi_daily)

        total_entry   = sum(p.get("total", 0) for p in positions)
        total_current = sum(
            p.get("pricing", {}).get("current_total", p.get("total", 0))
            for p in enriched
        )
        gain_abs = total_current - total_entry
        gain_pct = (gain_abs / total_entry * 100) if total_entry else 0

        supabase.table("clients").update({
            "total_current":      round(total_current, 2),
            "total_gain_abs":     round(gain_abs, 2),
            "total_gain_pct":     round(gain_pct, 4),
            "pricing_updated_at": now_utc,
        }).eq("id", client["id"]).execute()

        print(f"[SCHEDULER] {client['name']}: entrada R${total_entry:,.0f} → atual R${total_current:,.0f} ({gain_pct:+.2f}%)")

    except Exception as e:
        print(f"[SCHEDULER] Erro ao atualizar {client['name']}: {e}")
