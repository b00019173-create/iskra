// Вход по коду: один раз. Самого кода в программе нет, только его отпечаток.
import { $ } from './util.js';
import { desk } from './platform.js';
const H2 = '1a1e20e2fb2ff7af084247fedab71d3bf200f0aafaf31bc97610bedf83e44eb6';
const sha = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
// Отметка о входе хранится в трех местах: если одно не сохранилось, сработает другое
const kdb = v => new Promise(ok => { try { const r = indexedDB.open('iskra-key', 1); r.onupgradeneeded = () => r.result.createObjectStore('k'); r.onerror = () => ok(null); r.onsuccess = () => { const t = r.result.transaction('k', v ? 'readwrite' : 'readonly', { durability: 'strict' }), s = t.objectStore('k'), q = v ? s.put(v, 'key') : s.get('key'); t.oncomplete = () => { r.result.close(); ok(v || q.result || null); }; t.onerror = () => ok(null); }; } catch (e) { ok(null); } });
const keep = async k => { try { localStorage.setItem('iskra.key', k); } catch (e) { } await Promise.all([kdb(k), desk?.key?.(k).catch(() => null)]); };
export const isOpen = async () => { for (const f of [() => localStorage.getItem('iskra.key'), () => kdb(), () => desk?.key?.()]) { let k = null; try { k = await f(); } catch (e) { } if (k && await sha('open|' + k) === H2) { keep(k); return true; } } return false; };
export async function unlock() {
  if (await isOpen()) return; $('#lock').hidden = false; const i = $('#code'), msg = $('#codemsg'); let bad = 0;
  // русские буквы-двойники превращаем в латинские
  const RU = { А: 'A', В: 'B', С: 'C', Е: 'E', Н: 'H', К: 'K', М: 'M', Р: 'P', Т: 'T', Х: 'X', У: 'Y' };
  i.oninput = () => { const s = i.value.toUpperCase().replace(/[А-Я]/g, c => RU[c] || '').replace(/[^A-Z0-9]/g, '').slice(0, 25); i.value = s.match(/.{1,5}/g)?.join('-') || ''; msg.textContent = ''; };
  // Вставка: находит код даже внутри целого сообщения
  const put = t => { const s = String(t).toUpperCase().replace(/[А-ЯЁ]/g, c => RU[c] || ' ').replace(/[–—−]/g, '-'), m = /(?:^|[^A-Z0-9])([A-Z0-9]{5}(?:[\s-]+[A-Z0-9]{5}){4})(?![A-Z0-9])/.exec(s); i.value = m ? m[1] : t; i.oninput(); if (i.value.length === 29) $('#lockf').requestSubmit(); else msg.textContent = 'В буфере нет кода из 25 символов. Скопируйте код и попробуйте снова.'; };
  i.onpaste = e => { e.preventDefault(); put(e.clipboardData.getData('text')); }; const pb = $('#codepaste'); pb.hidden = !desk?.clip; pb.onclick = async () => put(await desk.clip());
  i.focus();
  await new Promise(ok => { $('#lockf').onsubmit = async e => { e.preventDefault(); const c = i.value.replace(/-/g, ''); if (c.length < 25) { msg.textContent = `Введено ${c.length} из 25 символов`; return; } const k = await sha('iskra|' + c); if (await sha('open|' + k) === H2) { await keep(k); ok(); } else { bad++; msg.textContent = 'Код неверный. Проверь символы.'; const b = $('#lockf button[type=submit]'); b.disabled = true; setTimeout(() => b.disabled = false, Math.min(30, bad * 2) * 1000); } }; });
  $('#lock').hidden = true;
}
