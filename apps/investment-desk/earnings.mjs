import {eventMarketSession, showWindow} from './sessions.mjs';

const eastern = new Intl.DateTimeFormat('en-CA', {timeZone:'America/New_York', year:'numeric', month:'2-digit', day:'2-digit'});
const timing = {pre:'盘前', regular:'盘中', post:'盘后'};

export function earningsContext(issuer, window, now = Date.now()) {
  const event = issuer?.event;
  const today = eastern.format(now);
  if (!event?.day || event.day < today) return null;
  const session = eventMarketSession(event.day, event.minutesEt);
  const inWindow = Boolean(window && event.day >= window.start && event.day <= window.end);
  const stale = issuer.stale || !Number.isFinite(Date.parse(issuer.checkedAt)) ||
    now - Date.parse(issuer.checkedAt) > 6 * 60 * 60_000;
  const label = showWindow(event.day, event.day) + (event.kind === 'call' ? ' 财报电话会' : ' 财报') +
    (session ? ' · ' + timing[session] : ' · 时段待确认');
  const windowLabel = window && (inWindow ? (event.day === window.end && session === 'post'
    ? '观察期末盘后' : '在观察期内') : '在观察期外');
  return {label, inWindow, stale, windowLabel, url:event.url,
    soon:Date.parse(event.day) - Date.parse(today) <= 14 * 86_400_000};
}
