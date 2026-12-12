This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Admin access setup

The Admin page uses the `ADMIN_ACCESS_CODE` cookie for access and performs its database operations through server-side API routes. Add these values to `.env.local` for local development and to the deployment platform's server environment for production:

```env
ADMIN_ACCESS_CODE=use-a-long-random-secret
SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key
```

Keep `SUPABASE_SERVICE_ROLE_KEY` server-only: do not prefix it with `NEXT_PUBLIC_`, expose it to client code, or commit it to the repository. The existing `NEXT_PUBLIC_SUPABASE_URL` must also be configured. Restart the dev server after changing environment variables.

## View counters

Apply `supabase/migrations/20261201000000_record_page_views.sql` to the Supabase project (for example, in the Supabase SQL Editor) before using the view counters. Opening an approved novel increments its total views; opening one of its chapters increments both that chapter's views and the novel's total. Each page visit, including a reload, counts as a view.

If the app reports that the view-counter function is missing, verify that this migration was run against the same Supabase project as `NEXT_PUBLIC_SUPABASE_URL`. The migration also requests a PostgREST schema-cache reload.

## Gemini novel drafts

The AI novel creation page uses Gemini to draft a Thai title and synopsis from the author's premise. Set `GEMINI_API_KEY` in `.env.local` for local development and in the deployment platform's server environment. Optionally set `GEMINI_MODEL`; it defaults to `gemini-3.8-flash`. Keep the Gemini key server-only and never prefix it with `NEXT_PUBLIC_`.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
