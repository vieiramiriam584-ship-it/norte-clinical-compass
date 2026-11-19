import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { Route } from "@/routes/_authenticated/interacoes";
import { EMPTY_WORKSPACE, insertRow, updateRow, type RuleRow } from "@/lib/db/workspace";

const rules: RuleRow[] = [];
vi.mock("@/lib/db/use-app", () => ({
  useApp: () => ({ ws: { ...EMPTY_WORKSPACE, rules }, isLoading: false }),
}));
vi.mock("@/lib/db/workspace", async (original) => ({
  ...await original<typeof import("@/lib/db/workspace")>(),
  useMutate: () => (save: () => Promise<unknown>) => save(),
  insertRow: vi.fn(async (_table, row) => {
    const saved = { ...row, id: "test-rule" };
    rules.push(saved);
    return saved;
  }),
  updateRow: vi.fn(async (_table, id, changes) => {
    const row = rules.find(rule => rule.id === id)!;
    return Object.assign(row, changes);
  }),
}));

it("opens the catalog without a patient and saves a new rule and its edits", async () => {
  const Page = Route.options.component!;
  const view = render(<Page />);
  fireEvent.click(screen.getByRole("button", { name: "Adicionar interação" }));
  let dialog = within(await screen.findByRole("dialog"));
  fireEvent.change(dialog.getAllByRole("textbox")[0], { target: { value: "Teste de cadastro" } });
  fireEvent.click(dialog.getByRole("button", { name: "Salvar" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(insertRow).toHaveBeenCalledWith("interaction_rules", expect.objectContaining({ title: "Teste de cadastro" }));
  view.rerender(<Page />);
  fireEvent.click(screen.getByRole("button", { name: "Editar interação" }));
  dialog = within(await screen.findByRole("dialog"));
  fireEvent.change(dialog.getAllByRole("textbox")[0], { target: { value: "Regra revisada" } });
  fireEvent.click(dialog.getByRole("button", { name: "Salvar" }));
  await waitFor(() => expect(updateRow).toHaveBeenCalledWith("interaction_rules", "test-rule", expect.objectContaining({ title: "Regra revisada" })));
});
