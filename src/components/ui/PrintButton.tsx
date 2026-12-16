"use client";

import { Button } from "./Button";
import { Printer } from "lucide-react";

/** Кнопка «Печать / PDF» – открывает системный диалог печати без полей. */
export function PrintButton() {
  const handlePrint = () => {
    if (typeof window !== "undefined") {
      window.print();
    }
  };

  return (
    <Button
      variant="secondary"
      size="md"
      icon={Printer}
      className="no-print"
      onClick={handlePrint}
    >
      Печать / PDF
    </Button>
  );
}
