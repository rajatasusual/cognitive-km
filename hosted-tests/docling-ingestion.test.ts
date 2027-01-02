import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { parseWithDocling } from "../src/lib/docling.server";

const env = process.env;
const required = [
  "SUPABASE_URL",
  "SUPABASE_PUBLISHABLE_KEY",
  "TEST_USER_ACCESS_TOKEN",
  "TEST_SECOND_USER_ACCESS_TOKEN",
];
const configured = required.every((key) => !!env[key]);

function pdfFixture(): string {
  const text = "BT /F1 18 Tf 50 750 Td (Docling hosted integration test) Tj ET";
  const stream = `<< /Length ${Buffer.byteLength(text)} >>\nstream\n${text}\nendstream`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    stream,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (const [index, object] of objects.entries()) {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets
    .slice(1)
    .map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`)
    .join("");
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return pdf;
}

function userClient(token: string) {
  return createClient(env["SUPABASE_URL"]!, env["SUPABASE_PUBLISHABLE_KEY"]!, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

describe.skipIf(!configured)("hosted Docling source storage", () => {
  const ownerToken = env["TEST_USER_ACCESS_TOKEN"]!;
  const otherToken = env["TEST_SECOND_USER_ACCESS_TOKEN"]!;
  let owner: ReturnType<typeof userClient> | null = null;
  let other: ReturnType<typeof userClient> | null = null;
  let storagePath: string | null = null;

  beforeAll(async () => {
    const ownerClient = userClient(ownerToken);
    owner = ownerClient;
    const otherClient = userClient(otherToken);
    other = otherClient;
    const { data, error } = await ownerClient.auth.getUser(ownerToken);
    if (error) throw error;
    if (!data.user) throw new Error("The hosted test user's access token is invalid.");
    const otherUser = await otherClient.auth.getUser(otherToken);
    if (otherUser.error) throw otherUser.error;
    if (!otherUser.data.user || otherUser.data.user.id === data.user.id) {
      throw new Error("The hosted RLS test requires access tokens for two distinct users.");
    }
    storagePath = `${data.user.id}/docling-${crypto.randomUUID()}/sample.pdf`;
  });

  afterAll(async () => {
    if (!owner || !storagePath) return;
    const { error } = await owner.storage.from("sources").remove([storagePath]);
    if (error) throw error;
  });

  it("uploads a private PDF, denies another user, and parses it with Docling", async () => {
    if (!owner || !other) throw new Error("Hosted test clients were not initialized.");
    const path = storagePath;
    if (!path) throw new Error("Storage path was not initialized.");
    const { error: uploadError } = await owner.storage
      .from("sources")
      .upload(path, new Uint8Array(Buffer.from(pdfFixture())), {
        contentType: "application/pdf",
        upsert: false,
      });
    if (uploadError) throw uploadError;

    const { data: foreignFile, error: foreignError } = await other.storage
      .from("sources")
      .download(path);
    expect(foreignError).not.toBeNull();
    expect(foreignFile).toBeNull();

    const parsed = await parseWithDocling(
      new Blob([pdfFixture()], { type: "application/pdf" }),
      "sample.pdf",
    );
    expect(parsed.markdown.toLowerCase()).toContain("docling");
    expect(parsed.pages.length).toBeGreaterThan(0);
  });
});
