# prisma-posts

Fila de posts do Instagram da Prisma Consultoria (@prismagovernanca).

- `posts/<AAAA-MM-DD>_<tema>/` — imagens (`slide-01.png`...), `legenda.txt` e `post.json`
- `post.json`: `{ "data": "AAAA-MM-DD", "status": "agendado|vetado|publicado", "imagens": [...] }`
- Toda terça às 8h (Brasília) o GitHub Actions publica o post `agendado` cuja data chegou.
- Para vetar: mude `status` para `vetado` (ou responda VETO ao e-mail de prévia).
- O token fica no segredo `IG_ACCESS_TOKEN` do repositório — nunca em arquivo.
