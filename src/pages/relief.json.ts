import type { APIRoute } from 'astro'
import { reliefData } from '../lib/relief'

// Traits du relief en hachures affiché derrière l'accueil : /relief.json, dessinés par src/lib/relief-canvas.ts
export const GET: APIRoute = () => new Response(reliefData(), { headers: { 'Content-Type': 'application/json; charset=utf-8' } })
