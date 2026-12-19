// Publica no Instagram o próximo post com status "agendado" cuja data já chegou.
// Uso: node scripts/publicar.mjs            -> publica
//      node scripts/publicar.mjs --teste    -> só confere o token
import fs from 'node:fs';
import path from 'node:path';

const TOKEN = process.env.IG_ACCESS_TOKEN;
// Token do tipo usuário do sistema (login unificado) -> Graph API do Facebook com o ID da conta Instagram.
const API = 'https://graph.facebook.com/v23.0';
const IG_USER_ID = process.env.IG_USER_ID || '17841480198142685'; // @prismagovernanca
const REPO_RAW = `https://raw.githubusercontent.com/${process.env.GITHUB_REPOSITORY}/main`;
if (!TOKEN) { console.error('IG_ACCESS_TOKEN ausente'); process.exit(1); }

async function call(method, url, params = {}) {
  const u = new URL(url);
  const body = new URLSearchParams({ ...params, access_token: TOKEN });
  const r = method === 'GET'
    ? await fetch(`${u}?${body}`)
    : await fetch(u, { method, body });
  const j = await r.json();
  if (j.error) throw new Error(`${url}: ${j.error.message}`);
  return j;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function esperarPronto(id) {
  for (let i = 0; i < 30; i++) {
    const s = await call('GET', `${API}/${id}`, { fields: 'status_code' });
    if (s.status_code === 'FINISHED') return;
    if (s.status_code === 'ERROR') throw new Error(`container ${id} falhou`);
    await sleep(5000);
  }
  throw new Error(`container ${id} não ficou pronto`);
}

const conta = await call('GET', `${API}/${IG_USER_ID}`, { fields: 'username' });
console.log(`Conta: @${conta.username} (${IG_USER_ID})`);
const me = { user_id: IG_USER_ID };
if (process.argv.includes('--teste')) process.exit(0);

const hoje = new Date().toISOString().slice(0, 10);
const dirs = fs.readdirSync('posts').filter((d) => fs.existsSync(path.join('posts', d, 'post.json'))).sort();
const alvo = dirs.map((d) => ({ d, p: JSON.parse(fs.readFileSync(path.join('posts', d, 'post.json'), 'utf8')) }))
  .find(({ p }) => p.status === 'agendado' && p.data <= hoje);
if (!alvo) { console.log('Nenhum post agendado para hoje.'); process.exit(0); }

const { d, p } = alvo;
const urls = p.imagens.map((f) => `${REPO_RAW}/posts/${encodeURIComponent(d)}/${f}`);
const legenda = fs.readFileSync(path.join('posts', d, 'legenda.txt'), 'utf8').trim();
console.log(`Publicando ${d} (${urls.length} imagem/ns)`);

let criacao;
if (urls.length === 1) {
  criacao = await call('POST', `${API}/${me.user_id}/media`, { image_url: urls[0], caption: legenda });
} else {
  const filhos = [];
  for (const url of urls) {
    const c = await call('POST', `${API}/${me.user_id}/media`, { image_url: url, is_carousel_item: 'true' });
    filhos.push(c.id);
  }
  for (const id of filhos) await esperarPronto(id);
  criacao = await call('POST', `${API}/${me.user_id}/media`, { media_type: 'CAROUSEL', children: filhos.join(','), caption: legenda });
}
await esperarPronto(criacao.id);
const pub = await call('POST', `${API}/${me.user_id}/media_publish`, { creation_id: criacao.id });
const info = await call('GET', `${API}/${pub.id}`, { fields: 'permalink' });
console.log(`Publicado: ${info.permalink}`);

p.status = 'publicado'; p.publicado_em = new Date().toISOString(); p.link = info.permalink;
fs.writeFileSync(path.join('posts', d, 'post.json'), JSON.stringify(p, null, 2) + '\n');
