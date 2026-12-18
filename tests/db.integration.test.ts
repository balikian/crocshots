// Checks the database rules against a real Supabase project. Skipped unless
// NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are set (vitest loads
// .env.local). Creates its own rows and deletes them afterwards.
//
// Set SMOKE_BASE_URL (for example http://localhost:3002 or the Vercel URL) to
// also run the end-to-end upload test through the real /api/upload route.

import { createClient } from '@supabase/supabase-js';
import exifr from 'exifr';
import { nanoid } from 'nanoid';
import sharp from 'sharp';
import { afterAll, describe, expect, it } from 'vitest';
import { wilson } from '@/lib/wilson';
import { METADATA_CHUNKS, webpChunks } from './webp-chunks';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY;
const smokeBase = process.env.SMOKE_BASE_URL;

const configured = !!url && !!serviceKey;

const client = (key: string) =>
  createClient(url!, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    // The project is shared with another app, so name the schema and bucket.
    db: { schema: 'crocshots' },
  });

describe.skipIf(!url || !serviceKey)('database rules', () => {
  // Skipped suites still run their body while collecting, so only connect when configured.
  const db = configured ? client(serviceKey!) : (null as unknown as ReturnType<typeof client>);
  const created: string[] = [];
  const runId = nanoid(8);
  const voter = (name: string) => `test-${runId}-${name}`;

  /** A test shot, visible unless hidden (by the admin) or pending (waiting for review). */
  async function makePhoto(opts: { uploader?: string; hidden?: boolean; pending?: boolean } = {}) {
    const id = nanoid(12);
    const { error } = await db.from('photos').insert({
      id,
      caption: 'integration test',
      width: 800,
      height: 600,
      uploader: opts.uploader ?? voter('uploader'),
      hidden: opts.hidden ?? opts.pending ?? false,
      needs_review: opts.pending ?? false,
    });
    if (error) throw error;
    created.push(id);
    return id;
  }

  const vote = (photoId: string, voterId: string, croc: boolean) =>
    db.rpc('cast_vote', { p_photo_id: photoId, p_voter_id: voterId, p_croc: croc });

  afterAll(async () => {
    if (created.length) await db.from('photos').delete().in('id', created);
    await db.from('rate_limits').delete().like('bucket', `test-${runId}%`);
  });

  it('counts one vote per voter per photo', async () => {
    const id = await makePhoto();
    const first = await vote(id, voter('a'), true);
    expect(first.error).toBeNull();
    expect(first.data).toMatchObject({ croc: 1, nots: 0, value: 1, counted: true });

    // Same voter again, opposite way: nothing changes, their first vote stands.
    const second = await vote(id, voter('a'), false);
    expect(second.data).toMatchObject({ croc: 1, nots: 0, value: 1, counted: false });

    const { count } = await db.from('votes').select('*', { count: 'exact', head: true }).eq('photo_id', id);
    expect(count).toBe(1);
  });

  it('refuses a vote on your own photo', async () => {
    const id = await makePhoto({ uploader: voter('me') });
    const { error } = await vote(id, voter('me'), true);
    expect(error?.message).toContain('own_photo');
  });

  it('refuses a vote on a hidden photo', async () => {
    const id = await makePhoto({ hidden: true });
    const { error } = await vote(id, voter('a'), true);
    expect(error?.message).toContain('photo_not_found');
  });

  it('keeps score equal to the Wilson lower bound', async () => {
    const id = await makePhoto();
    const votes = [true, true, false, true, true];
    for (const [i, croc] of votes.entries()) await vote(id, voter(`w${i}`), croc);
    const { data } = await db.from('photos').select('croc, nots, score').eq('id', id).single();
    expect(data).toMatchObject({ croc: 4, nots: 1 });
    expect(data!.score).toBeCloseTo(wilson(4, 5), 10);
  });

  it('ranks 40 of 42 above 1 of 1', async () => {
    expect(wilson(40, 42)).toBeGreaterThan(wilson(1, 1));
    const { data: a } = await db.rpc('wilson_lower', { croc: 40, total: 42 });
    const { data: b } = await db.rpc('wilson_lower', { croc: 1, total: 1 });
    expect(a).toBeCloseTo(wilson(40, 42), 10);
    expect(b).toBeCloseTo(wilson(1, 1), 10);
  });

  it('hides a photo at 3 reports, one per voter', async () => {
    const id = await makePhoto();
    const report = (v: string) => db.rpc('report_photo', { p_photo_id: id, p_voter_id: v, p_reason: 'spam' });

    expect((await report(voter('r1'))).data).toMatchObject({ counted: true, hidden: false });
    expect((await report(voter('r1'))).data).toMatchObject({ counted: false, hidden: false });
    expect((await report(voter('r2'))).data).toMatchObject({ counted: true, hidden: false });
    expect((await report(voter('r3'))).data).toMatchObject({ counted: true, hidden: true });
    const queued = await db.from('photos').select('hidden, needs_review').eq('id', id).single();
    expect(queued.data).toEqual({ hidden: true, needs_review: true });

    // Hidden: no more votes or reports.
    expect((await vote(id, voter('late'), true)).error?.message).toContain('photo_not_found');

    // Approve clears reports and unhides.
    await db.rpc('approve_photo', { p_photo_id: id });
    const { data } = await db.from('photos').select('reports, hidden, needs_review').eq('id', id).single();
    expect(data).toEqual({ reports: 0, hidden: false, needs_review: false });
    const { count } = await db.from('reports').select('*', { count: 'exact', head: true }).eq('photo_id', id);
    expect(count).toBe(0);
  });

  it('hides a shot at once on a "Posted without permission" report, for review', async () => {
    const id = await makePhoto();
    const { data } = await db.rpc('report_photo', { p_photo_id: id, p_voter_id: voter('me-in-it'), p_reason: 'no_permission' });
    expect(data).toMatchObject({ counted: true, hidden: true });
    const row = await db.from('photos').select('hidden, needs_review, reports').eq('id', id).single();
    expect(row.data).toEqual({ hidden: true, needs_review: true, reports: 1 });
  });

  it('starts new shots hidden and waiting for review', async () => {
    const id = nanoid(12);
    const { error } = await db.from('photos').insert({ id, width: 800, height: 600, uploader: voter('new') });
    expect(error).toBeNull();
    created.push(id);
    const { data } = await db.from('photos').select('hidden, needs_review').eq('id', id).single();
    expect(data).toEqual({ hidden: true, needs_review: true });

    // Waiting for review always means hidden.
    const shown = await db.from('photos').update({ hidden: false }).eq('id', id);
    expect(shown.error?.message).toContain('photos_review_is_hidden');
  });

  it('rejects unknown report reasons', async () => {
    const id = await makePhoto();
    const { error } = await db.rpc('report_photo', { p_photo_id: id, p_voter_id: voter('x'), p_reason: 'meh' });
    expect(error).not.toBeNull();
  });

  it('serves only shots the voter has not voted on, did not upload, and are visible', async () => {
    const me = voter('next');
    const own = await makePhoto({ uploader: me });
    const hidden = await makePhoto({ hidden: true });
    const pending = await makePhoto({ pending: true });
    const voted = await makePhoto();
    await vote(voted, me, true);
    const fresh = await makePhoto();

    // Exclude everything except our four test photos isn't possible (other
    // data may exist), so check the rule over many draws.
    const seen = new Set<string>();
    for (let i = 0; i < 25; i++) {
      const { data, error } = await db.rpc('next_photo', { p_voter_id: me, p_exclude: [] });
      expect(error).toBeNull();
      if (data?.[0]) seen.add(data[0].id);
    }
    expect(seen.has(own)).toBe(false);
    expect(seen.has(hidden)).toBe(false);
    expect(seen.has(pending)).toBe(false);
    expect(seen.has(voted)).toBe(false);

    const { data: skipped } = await db.rpc('next_photo', { p_voter_id: me, p_exclude: [fresh] });
    expect(skipped?.[0]?.id).not.toBe(fresh);
  });

  it('shares rate-limit counters across separate clients (serverless instances)', async () => {
    const bucket = `test-${runId}-rl`;
    const instanceA = client(serviceKey!);
    const instanceB = client(serviceKey!);
    const hit = (c: ReturnType<typeof client>) => c.rpc('rate_hit', { p_bucket: bucket, p_limit: 5, p_window_seconds: 3600 });

    const results: boolean[] = [];
    for (const c of [instanceA, instanceB, instanceA, instanceB, instanceA, instanceB]) {
      const { data, error } = await hit(c);
      expect(error).toBeNull();
      results.push(data as boolean);
    }
    expect(results).toEqual([true, true, true, true, true, false]);
  });

  it.skipIf(!publishableKey)('gives the browser key no access to tables or functions', async () => {
    const anon = client(publishableKey!);
    const read = await anon.from('photos').select('id, uploader').limit(1);
    expect(read.data ?? []).toEqual([]);
    const votes = await anon.from('votes').select('voter_id').limit(1);
    expect(votes.data ?? []).toEqual([]);
    const write = await anon.from('photos').insert({ id: nanoid(12), width: 200, height: 200, uploader: 'x' });
    expect(write.error).not.toBeNull();
    const rpc = await anon.rpc('cast_vote', { p_photo_id: 'x', p_voter_id: 'y', p_croc: true });
    expect(rpc.error).not.toBeNull();
  });
});

describe.skipIf(!url || !serviceKey || !smokeBase)('upload end to end', () => {
  // Skipped suites still run their body while collecting, so only connect when configured.
  const db = configured ? client(serviceKey!) : (null as unknown as ReturnType<typeof client>);
  let uploadedId: string | undefined;

  afterAll(async () => {
    if (!uploadedId) return;
    await db.from('photos').delete().eq('id', uploadedId);
    await db.storage.from('crocshots').remove([`${uploadedId}.webp`]);
  });

  it('stores an uploaded photo with no EXIF or GPS data', async () => {
    const input = await sharp({ create: { width: 900, height: 700, channels: 3, background: '#68b462' } })
      .jpeg()
      .withExif({ IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '37/1 48/1 30/1', GPSLongitudeRef: 'W', GPSLongitude: '122/1 25/1 10/1' } })
      .toBuffer();
    expect((await exifr.gps(input))?.latitude).toBeGreaterThan(37);

    const form = new FormData();
    form.append('photo', new Blob([new Uint8Array(input)], { type: 'image/jpeg' }), 'gps.jpg');
    form.append('caption', 'GPS strip test');
    form.append('consent', 'yes');
    const res = await fetch(`${smokeBase}/api/upload`, { method: 'POST', body: form });
    const body = await res.json();
    expect(res.status, JSON.stringify(body)).toBe(201);
    uploadedId = body.id;

    // It waits for the admin's approval.
    const row = await db.from('photos').select('hidden, needs_review').eq('id', uploadedId).single();
    expect(row.data).toEqual({ hidden: true, needs_review: true });

    const stored = await db.storage.from('crocshots').download(`${uploadedId}.webp`);
    expect(stored.error).toBeNull();
    const bytes = Buffer.from(await stored.data!.arrayBuffer());
    const meta = await sharp(bytes).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.exif).toBeUndefined();
    expect(webpChunks(bytes).filter((c) => METADATA_CHUNKS.includes(c))).toEqual([]);
  });
});
