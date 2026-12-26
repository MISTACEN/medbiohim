/**
 * Клиент очереди мнемоник (У-788): пути — только через реестр endpoints.teacher.
 * Серверная модель статусов и прав: воркер (teacher/mnemonics + mnemonic-review).
 */
import { api } from "./client";
import { endpoints } from "../endpoints";
import type { ApiResult } from "./types";
import type { MnemonicStatus } from "@/components/admin/mnemonic-review-client";

export type MnemonicProposalItem = {
  id: string;
  text: string;
  question?: string | null;
  status: MnemonicStatus;
  source?: string | null;
  reviewedBy?: string | null;
  createdAt?: string;
  updatedAt?: string;
  published?: boolean;
};

export function listTeacherMnemonics(options: RequestInit = {}): Promise<ApiResult<{ items: MnemonicProposalItem[] }>> {
  return api<{ items: MnemonicProposalItem[] }>(endpoints.teacher.mnemonics(), options);
}

/** Проверенные (published) мнемоники — студентам; очередь целиком только teacher/admin. */
export function listPublishedMnemonics(options: RequestInit = {}): Promise<ApiResult<{ items: MnemonicProposalItem[] }>> {
  return api<{ items: MnemonicProposalItem[] }>(endpoints.teacher.mnemonicsPublished(), options);
}

export function createTeacherMnemonic(input: {
  text: string;
  question?: string;
  source?: string;
}): Promise<ApiResult<{ item: MnemonicProposalItem }>> {
  return api<{ item: MnemonicProposalItem }>(endpoints.teacher.mnemonics(), {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function moderateTeacherMnemonic(
  id: string,
  action: "approve" | "reject" | "revise" | "submit",
): Promise<ApiResult<{ item: MnemonicProposalItem }>> {
  return api<{ item: MnemonicProposalItem }>(endpoints.teacher.mnemonicItem(id), {
    method: "PATCH",
    body: JSON.stringify({ action }),
  });
}
