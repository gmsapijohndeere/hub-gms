# HUB GMS

Create a project named "HUB GMS", an internal web app (Portuguese pt-BR UI) for GMS Agronegócios, an agricultural company in Mato Grosso, Brazil, with 6 farms (SM Santa Maria, VS Vale do Sol, UI Uirapuru, MJ Maria José, AL Aliança, CR Cristalina). Desktop-first, responsive for mobile.

IMPORTANT: Do NOT create or enable a new backend/database. The data lives in an existing external Supabase project (schema `hub`) that I will connect afterwards. For now, build the app shell with a Supabase client configured through environment variables (VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY) and a thin data-access layer (src/lib/api.ts) so every screen can be wired later.

Brand (strict): background Alabaster #F1F0E7, text Neutral Black #222222, primary Olive Green #A0C64B, secondary Olive Deep Green #3E5923, accents Golden Mustard #E1B75A and Earth Brown #6D4B16. Font Gilroy with Montserrat as fallback. No pure white/black backgrounds.

Build now:
1. Login page (email + password via Supabase Auth) and a protected layout with a left sidebar: "Analisar Máquina", "Analisar Trabalho", "Andamento da Atividade", "Planejamento", "Cadastros". Show the signed-in user and role (admin / editor / leitor) in the header. Include a demo mode while the database is not connected.
2. "Cadastros" page with tabs: Talhões, Culturas, Variedades, Produtos. Talhões tab: table with filters (fazenda, busca por código) showing código, fazenda, área real (ha), fonte da área, ativo. Use clearly marked mock data until the database is connected.
3. "Planejamento" page: cascading filters Safra → Fazenda → Operação (Plantio / Aplicação) → Cultura (Milho, Algodão, Soja, Arroz) → multi-select of talhões (with area), then a form for variedade/produto, população/dose, janela de datas. Save button calls the api layer (stub for now).
4. Other pages: empty states titled with the page name.

Keep code clean and typed (TypeScript), small components, all data access only through src/lib/api.ts.

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/755fa8df-c6fe-4652-b7f7-eb82d56ab452).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
