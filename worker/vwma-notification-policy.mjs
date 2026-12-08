// Hourly Telegram reports are opt-in. The 20:00 final report remains enabled.
export const hourlyVwmaEnabled=env=>env.VWMA_HOURLY_TELEGRAM_ENABLED==='true';
export const automaticVwmaAllowed=(env,time)=>time==='2000'||hourlyVwmaEnabled(env);
