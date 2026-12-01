import { parseDocument } from 'htmlparser2';
import { findAll, textContent } from 'domutils';
import type { Element } from 'domhandler';

const sources = {
  AMD: {url:'https://ir.amd.com/news-events/ir-calendar', format:'amd'},
  AVGO: {url:'https://investors.broadcom.com/', format:'broadcom'},
  MU: {url:'https://investors.micron.com/rss/PressRelease.aspx?LanguageId=1', page:'https://investors.micron.com/events-and-presentations/', format:'press'},
  NVDA: {url:'https://investor.nvidia.com/rss/PressRelease.aspx?LanguageId=1', page:'https://investor.nvidia.com/events-and-presentations/events-and-presentations/default.aspx', format:'press'},
  SNDK: {url:'https://investor.sandisk.com/news-events/events', format:'sandisk'}
} as const;

type Source = typeof sources[keyof typeof sources];
type Event = {day:string; minutesEt:number|null; kind:'call'|'release'; url:string};
type Issuer = {url:string; checkedAt:string|null; event:Event|null; stale:boolean};
type Snapshot = {retryAt:number; issuers:Record<string, Issuer>};
const cacheKey = 'investment/earnings/v2';
const eastern = new Intl.DateTimeFormat('en-CA', {timeZone:'America/New_York', year:'numeric', month:'2-digit', day:'2-digit'});
const months = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
const englishDate = /\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s+(\d{1,2}),?\s+(20\d{2})\b/i;
const earnings = /\b(?:earnings (?:conference )?call|(?:quarter(?:ly)?|fiscal year|full[- ]year).*?\b(?:financial )?results)\b/i;
const scheduled = /\b(?:to (?:report|announce|release)|sets? (?:the )?(?:date|conference call)|reschedules?|has rescheduled)\b/i;

const hasClass = (node:Element, name:string) => (node.attribs.class || '').split(/\s+/).includes(name);
const text = (node:Element|undefined) => node ? textContent(node).replace(/\s+/g, ' ').trim() : '';
const tag = (node:Element, name:string) => findAll(element => element.name === name, node.children)[0];

function dateValue(year:number, month:number, day:number) {
  const time = new Date(Date.UTC(year, month - 1, day));
  return time.getUTCMonth() === month - 1 && time.getUTCDate() === day ? time.toISOString().slice(0, 10) : null;
}

function eventDate(value:string) {
  const written = value.match(englishDate);
  if (written) return dateValue(Number(written[3]), months.indexOf(written[1].slice(0, 3).toLowerCase()) + 1, Number(written[2]));
  const iso = value.match(/^(20\d{2})-(\d{2})-(\d{2})(?:T|$)/);
  if (iso) return dateValue(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const numeric = value.match(/^(\d{1,2})\/(\d{1,2})\/(20\d{2})\b/);
  return numeric ? dateValue(Number(numeric[3]), Number(numeric[1]), Number(numeric[2])) : null;
}

function eventTime(value:string) {
  const match = value.match(/\b(\d{1,2})(?::(\d{2}))?\s*([ap])\.?m\.?\s*(eastern|central|mountain|pacific|e[ds]?t|c[ds]?t|m[ds]?t|p[ds]?t)\b/i);
  if (!match) return null;
  const [, hour, minute = '0', period, zone] = match;
  const offset = 'ecmp'.indexOf(zone[0].toLowerCase()) * 60;
  const result = ((Number(hour) % 12) + (period.toLowerCase() === 'p' ? 12 : 0)) * 60 + Number(minute) + offset;
  return Number(hour) > 0 && Number(hour) <= 12 && Number(minute) < 60 && result < 1440 ? result : null;
}

function sourceLink(value:string, source:Source) {
  try {
    const url = new URL(value, source.url);
    const valid = url.hostname === new URL(source.url).hostname ||
      (source.url.startsWith('https://investor.nvidia.com/') && url.hostname === 'nvidianews.nvidia.com');
    if (!valid || url.username || url.password || url.port || !['http:', 'https:'].includes(url.protocol)) return null;
    if (!/^\/(?:news(?:-events|-releases)?\/|events\/)/.test(url.pathname)) return null;
    url.protocol = 'https:';
    url.search = '';
    url.hash = '';
    return url.href;
  } catch {
    return null;
  }
}

async function fetchPage(url:string) {
  const response = await fetch(url, {redirect:'manual', signal:AbortSignal.timeout(6500), headers:{'user-agent':'PTUniverseResearch/1.0', accept:'text/html,application/rss+xml,application/xml,text/xml'}});
  if (!response.ok || !response.body) throw Error('Issuer source unavailable');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let size = 0, output = '';
  for (;;) {
    const {done, value} = await reader.read();
    if (done) return output + decoder.decode();
    size += value.byteLength;
    if (size > 900_000) {
      await reader.cancel();
      throw Error('Issuer response exceeds size limit');
    }
    output += decoder.decode(value, {stream:true});
  }
}

function calendarEvents(raw:string, source:Source) {
  const root = parseDocument(raw);
  const amd = source.format === 'amd';
  const sandisk = source.format === 'sandisk';
  const listing = findAll(node => amd ? node.name === 'article' && hasClass(node, 'media')
    : sandisk ? node.name === 'article' && hasClass(node, 'nir-widget-article')
      : node.name === 'table' && hasClass(node, 'webcast-events'), root.children);
  if (!listing.length && !findAll(node => node.name === 'h2' && /upcoming events/i.test(text(node)), root.children).length) {
    throw Error('Issuer calendar format changed');
  }
  const rows = amd || sandisk ? listing : listing.flatMap(node => findAll(row => row.name === 'tr', node.children));
  const titleClass = amd ? 'media-heading' : 'field-nir-event-title';
  const dateClass = sandisk ? 'nir-widget--event--date' : 'web-date';
  return rows.flatMap(row => {
    const heading = findAll(node => hasClass(node, titleClass), row.children)[0];
    const link = heading && tag(heading, 'a');
    if (!link || !earnings.test(text(link))) return [];
    const date = amd ? tag(row, 'time') : findAll(node => hasClass(node, dateClass), row.children)[0];
    if (!date && !amd && !sandisk) return []; // Broadcom repeats each event in a tooltip row.
    const day = eventDate(date?.attribs.datetime || text(date));
    const url = sourceLink(link.attribs.href, source);
    if (!day || !url) throw Error('Issuer earnings event has no readable date or link');
    return [{day, minutesEt:eventTime(text(date)), kind:'call' as const, url}];
  });
}

function callSchedule(value:string) {
  return value.match(/\b(?:earnings (?:conference )?call|conference call|webcast)\s+(?:is scheduled (?:for|on)|(?:will be )?held on|on|for)\s+(.{1,180})/i)?.[1] || '';
}

function callDate(schedule:string, published:string) {
  const exact = eventDate(schedule.split(/\bat\b/i)[0]);
  if (exact) return exact;
  const match = schedule.match(/^\s*(?:[a-z]+,\s*)?([a-z]{3,9})\.?\s+(\d{1,2})(?=,?\s+(?:at\b|from\b))/i);
  const posted = Date.parse(published);
  const month = match && months.indexOf(match[1].slice(0, 3).toLowerCase()) + 1;
  if (!match || !month || !Number.isFinite(posted)) return null;
  const postedDay = eastern.format(posted);
  const year = Number(postedDay.slice(0,4)) + (month < Number(postedDay.slice(5,7)) ? 1 : 0);
  const day = dateValue(year, month, Number(match[2]));
  const elapsed = Date.parse(day || '') - Date.parse(postedDay);
  return elapsed >= 0 && elapsed <= 90 * 86_400_000 ? day : null;
}

async function pressEvents(raw:string, source:Source, today:string):Promise<Event[]> {
  const xml = parseDocument(raw, {xmlMode:true});
  const channel = findAll(node => node.name === 'channel', xml.children)[0];
  if (!channel) throw Error('Issuer feed format changed');
  const announcements = findAll(node => node.name === 'item', channel.children).filter(item => {
    const title = text(tag(item, 'title'));
    return scheduled.test(title) && (earnings.test(title) || /financial results/i.test(title));
  });
  const item = announcements[0];
  if (!item) return [];
  const title = text(tag(item, 'title'));
  const url = sourceLink(text(tag(item, 'link')), source);
  if (!url) throw Error('Issuer feed has an unsupported announcement link');
  const titleDay = eventDate(title);
  if (titleDay && titleDay < today) return [];
  let description = text(tag(item, 'description'));
  if (!callSchedule(description)) {
    try {
      const release = parseDocument(await fetchPage(url));
      const meta = findAll(node => node.name === 'meta' && node.attribs.name === 'description', release.children)[0];
      description = meta?.attribs.content || description;
    } catch (error) {
      if (!titleDay) throw error;
    }
  }
  const schedule = callSchedule(description);
  const callDay = callDate(schedule, text(tag(item, 'pubDate')));
  if (callDay) return [{day:callDay, minutesEt:eventTime(schedule), kind:'call', url}];
  if (!titleDay) throw Error('Issuer release has no readable schedule');
  return [{day:titleDay, minutesEt:null, kind:'release', url}];
}

async function refreshCalendar(env:Env, old:Snapshot|null, now:number):Promise<Snapshot> {
  const today = eastern.format(now);
  const checkedAt = new Date(now).toISOString();
  const entries = await Promise.all(Object.entries(sources).map(async ([symbol, source]):Promise<[string,Issuer]> => {
    const url = source.format === 'press' ? source.page : source.url;
    const saved = old?.issuers[symbol];
    try {
      const raw = await fetchPage(source.url);
      const events = source.format === 'press' ? await pressEvents(raw, source, today) : calendarEvents(raw, source);
      const event = events.filter(value => value.day >= today).sort((a,b) => a.day.localeCompare(b.day))[0] ?? null;
      // The press feed rolls off older announcements even before the event takes place.
      if (source.format === 'press' && !event && saved?.event && saved.event.day >= today) {
        return [symbol, {...saved, stale:true}];
      }
      return [symbol, {url, checkedAt, event, stale:false}];
    } catch {
      return [symbol, {url, checkedAt:saved?.checkedAt ?? null, event:saved?.event ?? null, stale:true}];
    }
  }));
  const retryMinutes = entries.some(([, value]) => value.stale) ? 30 : 360;
  const snapshot = {retryAt:now + retryMinutes * 60_000, issuers:Object.fromEntries(entries)};
  await env.PT_UNIVERSE_DATA.put(cacheKey, JSON.stringify(snapshot), {expirationTtl:1_209_600});
  return snapshot;
}

let pending:Promise<Snapshot>|null = null;

export async function investmentEarnings(env:Env, now = Date.now()) {
  const cached = await env.PT_UNIVERSE_DATA.get<Snapshot>(cacheKey, 'json');
  if (cached && cached.retryAt > now) return {issuers:cached.issuers};
  pending ??= refreshCalendar(env, cached, now).finally(() => { pending = null; });
  return {issuers:(await pending).issuers};
}
