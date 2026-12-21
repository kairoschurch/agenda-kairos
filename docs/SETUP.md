# Colocar no ar (passo a passo)

Tudo no plano gratuito. Use o **e-mail da igreja** em todas as contas e ative a **verificação em duas etapas**. Guarde as senhas num gerenciador de senhas compartilhado com o Apóstolo. Nunca cole senhas ou chaves secretas em chat.

## 1. Contas
1. **Google** — se o e-mail da igreja não for Gmail, crie uma conta Google com ele.
2. **GitHub** — crie a conta e um repositório **privado** `agenda-kairos`. Adicione sua conta pessoal como colaborador.
3. **Supabase** (supabase.com) — entre com o GitHub da igreja, crie a organização "Kairós Church" e convide sua conta pessoal.
4. **Cloudflare** (dash.cloudflare.com) — para hospedar o site.

## 2. Banco de dados (Supabase)
1. Novo projeto: nome `agenda-kairos`, região **South America (São Paulo)**, senha forte do banco (guarde-a).
2. No computador, dentro da pasta do projeto:
   ```bash
   npx supabase login
   npx supabase link --project-ref <ref-do-projeto>
   npx supabase db push          # cria tabelas, regras e a agenda de 2027
   npx supabase functions deploy agenda-ics --no-verify-jwt   # link da agenda para o celular
   ```
3. Em **Project Settings → API**, anote a **URL do projeto** e a **chave pública** (publishable/anon). Elas vão para a hospedagem.

## 3. Entrar com Google
1. Acesse console.cloud.google.com com a conta da igreja → crie o projeto "Agenda Kairós".
2. **APIs e serviços → Tela de consentimento OAuth**: tipo *Externo*, nome "Agenda Kairós", e-mail de suporte da igreja. Escopos: só os básicos (email, profile). Publique o app ("Em produção"); com escopos básicos não precisa de verificação.
3. **Credenciais → Criar credenciais → ID do cliente OAuth → Aplicativo da Web**:
   - Origens JavaScript autorizadas: o endereço do site (passo 4)
   - URIs de redirecionamento autorizados: `https://<ref-do-projeto>.supabase.co/auth/v1/callback`
4. Copie o **Client ID** e o **Client secret** e cole em **Supabase → Authentication → Sign In / Providers → Google** (ative).
5. Em **Supabase → Authentication → Sign In / Providers → Email**, **desative** o login por e-mail (só Google).
6. Em **Supabase → Authentication → URL Configuration**: *Site URL* = o endereço do site (passo 4) e adicione a mesma URL em *Redirect URLs*.

## 4. Site (Cloudflare)
1. Cloudflare → Workers & Pages → Criar → **Importar um repositório** → escolha `agenda-kairos`.
2. Comando de build `npm run build`; comando de deploy `npx wrangler deploy` (padrão). A configuração já está em `wrangler.jsonc`.
3. Não precisa de variáveis: a URL do Supabase e a chave pública ficam em `.env.production`. Se trocar de projeto Supabase, atualize esse arquivo.
4. O endereço fica em **Settings → Domains & Routes** (`https://agenda-kairos.<sua-conta>.workers.dev`). Cada push no GitHub publica de novo sozinho.

## 5. Primeiro acesso
1. **Você entra primeiro** → vira **master** automaticamente.
2. Ap. Rogério, Ap. Fabiana e Pb. Edmar entram com Google e preenchem o cadastro. Em **Usuários**, libere e mude o papel para **Admin**.
3. Avise os líderes no grupo para entrarem; os admins liberam em **Usuários**.

## 6. Manter ativo e backup (GitHub Actions)
No repositório: **Settings → Secrets and variables → Actions → New repository secret**:
- `SUPABASE_URL` e `SUPABASE_ANON_KEY` — usados pelo "Manter Supabase ativo" (ping 2x por semana; o plano grátis pausa após 7 dias sem uso).
- `SUPABASE_DB_URL` — Supabase → **Connect** → *Session pooler* (com a senha do banco). Usado pelo backup semanal (fica em Actions → Backup semanal → artefatos, por 90 dias).

Para rodar na hora: aba **Actions** → escolha o fluxo → **Run workflow**.

## 7. Todo ano
- **Configurações → Cultos fixos → Gerar cultos de um ano**.
- **Configurações → Festas do Senhor e Outras datas → Gerar datas** (e ajuste o que precisar).
- Cadastre a Conferência/Aniversário do ano como evento (tipo Conferência) **antes** de gerar os cultos, para os dias dela não receberem culto.
