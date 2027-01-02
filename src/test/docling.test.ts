import { afterEach, describe, expect, it, vi } from "vitest";

import {
  checkDoclingHealth,
  citationPages,
  parseWithDocling,
  pagesFromDoclingJson,
} from "@/lib/docling.server";

const originalUrl = process.env["DOCLING_SERVER_URL"];

afterEach(() => {
  vi.unstubAllGlobals();
  if (originalUrl === undefined) delete process.env["DOCLING_SERVER_URL"];
  else process.env["DOCLING_SERVER_URL"] = originalUrl;
});

describe("Docling parser", () => {
  it.each(["brief.pdf", "report.docx", "slides.pptx", "data.xlsx"])(
    "sends %s to Docling and retains page citations",
    async (filename) => {
      const fetchMock = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            document: {
              md_content: "# Quarterly results\nRevenue increased by 12%.",
              json_content: {
                pages: { "1": { size: { width: 600, height: 800 } } },
                texts: [
                  {
                    text: "Revenue increased by 12%.",
                    prov: [{ page_no: 1, bbox: { l: 10, t: 20, r: 90, b: 40 } }],
                  },
                ],
              },
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
      vi.stubGlobal("fetch", fetchMock);

      const result = await parseWithDocling(new Blob(["sample"]), filename);

      expect(result.markdown).toContain("Quarterly results");
      expect(result.pages).toEqual([
        expect.objectContaining({ pageNumber: 1, content: "Revenue increased by 12%." }),
      ]);
      expect(citationPages("Revenue increased by 12%.", result.pages)).toEqual([1]);
      const form = fetchMock.mock.calls[0]?.[1]?.body as FormData;
      expect((form.get("files") as File).name).toBe(filename);
      expect(form.getAll("to_formats")).toEqual(["md", "json"]);
      expect(form.get("do_ocr")).toBe("false");
      expect(form.get("do_table_structure")).toBe("true");
    },
  );

  it("groups Docling elements by page and preserves element provenance", () => {
    const pages = pagesFromDoclingJson({
      texts: [
        { text: "Page two", prov: [{ page_no: 2, bbox: [0, 0, 1, 1] }] },
        { text: "Page one", prov: [{ page_no: 1, bbox: [0, 0, 1, 1] }] },
        { text: "Page one", prov: [{ page_no: 1, bbox: [1, 1, 2, 2] }] },
      ],
    });

    expect(pages.map((page) => page.pageNumber)).toEqual([1, 2]);
    expect(pages[0]?.content).toBe("Page one");
    expect(pages[0]?.provenance).toMatchObject({
      elements: [{ page_no: 1 }, { page_no: 1 }],
    });
    expect(citationPages("Page two", pages)).toEqual([2]);
  });

  it("maps table-style excerpts despite Markdown separators", () => {
    const pages = pagesFromDoclingJson({
      texts: [
        { text: "Project", prov: [{ page_no: 3, bbox: [0, 0, 1, 1] }] },
        { text: "North", prov: [{ page_no: 3, bbox: [0, 0, 1, 1] }] },
      ],
    });

    expect(citationPages("| Project | North |", pages)).toEqual([3]);
  });

  it("reports parser startup instructions when the local service is unreachable", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("connection refused")));

    await expect(checkDoclingHealth()).rejects.toThrow("bun run parser:dev");
  });

  it("surfaces Docling response failures", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("unsupported format", { status: 422 })),
    );

    await expect(parseWithDocling(new Blob(["sample"]), "file.pdf")).rejects.toThrow(
      "Docling failed (HTTP 422): unsupported format",
    );
  });
});
