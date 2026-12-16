import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { PdfMentorLink } from "@/components/study/PdfMentorLink";
import { PDFMENTOR_BASE } from "@/lib/pdfmentor";

describe("PdfMentorLink", () => {
  it("показывает ссылку в новом окне и передаваемый контекст", () => {
    render(
      <PdfMentorLink
        context={{
          subject: "physiology",
          topic: "Нервная ткань",
          document: "lec-42",
          page: 12,
          fromUrl: "/subjects/physiology/lesson/3",
        }}
      />,
    );

    const link = screen.getByRole("link", { name: /Открыть в PdfMentor/i });
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    const href = link.getAttribute("href") || "";
    expect(href.startsWith(`${PDFMENTOR_BASE}?`)).toBe(true);
    expect(href).toContain("subject=physiology");
    expect(href).toContain("document=lec-42");
    expect(screen.getByTestId("pdfmentor-context").textContent).toContain("тема: Нервная ткань");
    expect(screen.getByTestId("pdfmentor-context").textContent).toContain("стр. 12");
  });
});
