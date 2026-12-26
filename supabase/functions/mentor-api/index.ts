import { createClient } from 'npm:@supabase/supabase-js@2';
import * as pdf from 'npm:pdf-lib@1.17.1';
import { createHandler } from './handler.js';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
// deno-lint-ignore no-explicit-any
const model = new (globalThis as any).Supabase.ai.Session('gte-small');
const embed = async (text: string) => JSON.stringify(await model.run(text, { mean_pool: true, normalize: true }));

Deno.serve(createHandler({ db, pdf, embed, env: { YOUTUBE_API_KEY: Deno.env.get('YOUTUBE_API_KEY') } }));
