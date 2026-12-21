# Agenda Kairós

Agenda da Kairós Church — Casa Apostólica: visão geral da agenda para líderes e coordenadores, solicitação de datas e espaços e aprovação pelos admins. Feito para o celular.

- **Regras do sistema:** [docs/REGRAS.md](docs/REGRAS.md)
- **Colocar no ar:** [docs/SETUP.md](docs/SETUP.md)

## O que tem
- Agenda (mês + lista) com cultos, Ceia, Conferência, **Festas do Senhor** e **Outras datas** de 2027 já carregados.
- Solicitação com repetição (ex.: "todo 2º sábado do mês"), escolha de espaços, pedido de apoio (Som, Mídia, Louvor, Limpeza) e checagem de conflito antes de enviar.
- Aprovação por série ou por data, pedidos de alteração, cancelamento, histórico completo.
- Pedidos de apoio para Sonoplastia, Mídia, Louvor e Obreiros.
- Escala de pregadores e convidados.
- Mensagem pronta para o grupo de WhatsApp após cada ação.
- Link pessoal para ver a agenda no calendário do celular.
- Tema claro/escuro, instalável na tela inicial (PWA).

## Tecnologia
- **Front-end:** React + Vite + TypeScript + Tailwind, TanStack Query.
- **Back-end:** Supabase (Postgres, login Google, permissões por RLS, regras de negócio em funções SQL, função `agenda-ics`).
- **Hospedagem:** Cloudflare Pages.

```
src/
  pages/          telas (Agenda, Solicitar, Evento, Aprovações, Apoios, Usuários, Histórico, Configurações…)
  components/     componentes visuais e de domínio
  lib/            dados (Supabase), datas no fuso de Brasília, recorrência, WhatsApp, Festas
supabase/
  migrations/     estrutura, regras (RPC + RLS + histórico) e dados de 2027
  functions/      agenda-ics (feed de calendário)
  tests/          testes das regras de negócio (pgTAP)
```

## Rodar localmente
Requer Node 20+ e Docker.

```bash
npm install
npm run db:start            # Supabase local
cp .env.example .env.local  # use a URL/chave que o comando acima mostrar; VITE_DEV_LOGIN=true
npm run dev                 # http://127.0.0.1:5173
```

Com `VITE_DEV_LOGIN=true` a tela de entrada mostra login por e-mail/senha (só para desenvolvimento).

## Testes
```bash
npm test          # recorrência, fuso, geração das Festas
npm run db:test   # regras de negócio no banco (permissões, conflitos, aprovação, apoios…)
```
