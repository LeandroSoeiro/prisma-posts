// Publica no Instagram o próximo post com status "agendado" cuja data já chegou.
// Uso: node scripts/publicar.mjs            -> publica
//      node scripts/publicar.mjs --teste    -> só confere o token
import fs from 'node:fs';
import path from 'node:path';

const TOKEN = process.env.IG_ACCESS_TOKEN;
let API = 'https://graph.facebook.com/v23.0';
let IG_USER_ID = process.env.IG_USER_ID || '17841480198142685'; // @prismagovernanca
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

// Descobre o endereço da API e o ID da conta Instagram a partir do próprio token.
async function tentar(desc, fn) { try { const r = await fn(); console.log(`ok   ${desc}`); return r; } catch (e) { console.log(`falha ${desc}: ${e.message.split(':').slice(-1)[0].trim()}`); return null; } }
let conta = null;
const ig = await tentar('graph.instagram.com/me', () => call('GET', 'https://graph.instagram.com/me', { fields: 'user_id,username' }));
if (ig) { API = 'https://graph.instagram.com'; IG_USER_ID = ig.user_id; conta = ig.username; }
if (!conta) {
  const fb = await tentar('graph.facebook.com/me', () => call('GET', `${API}/me`, { fields: 'id,name' }));
  const pags = await tentar('me/accounts', () => call('GET', `${API}/me/accounts`, { fields: 'name,instagram_business_account{id,username}' }));
  for (const pg of pags?.data || []) if (pg.instagram_business_account) console.log(`  página ${pg.name} -> @${pg.instagram_business_account.username} ${pg.instagram_business_account.id}`);
  const achada = (pags?.data || []).map((pg) => pg.instagram_business_account).find((a) => a && a.username === 'prismagovernanca');
  if (achada) { IG_USER_ID = achada.id; conta = achada.username; }
  if (!conta && fb) {
    const direto = await tentar('me?fields=instagram_business_account', () => call('GET', `${API}/me`, { fields: 'instagram_business_account{id,username}' }));
    if (direto?.instagram_business_account) { IG_USER_ID = direto.instagram_business_account.id; conta = direto.instagram_business_account.username; }
  }
  const BIZ = process.env.META_BUSINESS_ID || '104742437231745'; // Guru Site Agência Digital
  for (const edge of ['instagram_accounts', 'owned_instagram_accounts', 'client_instagram_accounts', 'instagram_business_accounts']) {
    if (conta) break;
    const r = await tentar(`business/${edge}`, () => call('GET', `${API}/${BIZ}/${edge}`, { fields: 'id,username' }));
    for (const a of r?.data || []) { console.log(`  ${edge}: @${a.username} ${a.id}`); if (a.username === 'prismagovernanca') { IG_USER_ID = a.id; conta = a.username; } }
  }
  if (!conta) {
    const asg = await tentar('me/assigned_pages', () => call('GET', `${API}/me/assigned_pages`, { fields: 'name,instagram_business_account{id,username}' }));
    for (const pg of asg?.data || []) { console.log(`  assigned ${pg.name} -> ${pg.instagram_business_account?.username || '-'}`); const a = pg.instagram_business_account; if (a?.username === 'prismagovernanca') { IG_USER_ID = a.id; conta = a.username; } }
    const perm = await tentar('me/permissions', () => call('GET', `${API}/me/permissions`));
    console.log('  permissões: ' + (perm?.data || []).filter((x) => x.status === 'granted').map((x) => x.permission).join(', '));
    console.log(`  me/accounts retornou ${0} páginas`.replace('0', String((await call('GET', `${API}/me/accounts`)).data.length)));
  }
  if (!conta && IG_USER_ID) { const c = await tentar(`id ${IG_USER_ID}`, () => call('GET', `${API}/${IG_USER_ID}`, { fields: 'username' })); conta = c?.username; }
}
if (!conta) { console.error('Não encontrei a conta Instagram com este token.'); process.exit(1); }
console.log(`Conta: @${conta} (${IG_USER_ID}) via ${API}`);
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
