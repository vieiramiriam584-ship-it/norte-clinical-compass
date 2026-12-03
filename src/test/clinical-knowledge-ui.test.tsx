import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import type { SubstanceRow, Workspace } from "@/lib/db/workspace";
import { ClinicalKnowledgePanel } from "@/components/clinical/ClinicalKnowledgePanel";
import { QualitativeEffectsEditor } from "@/components/substances/QualitativeEffectsEditor";
import { CURATED_MONOGRAPHS } from "@/lib/pharma/curated-pharmacology";
import { readQualitativeEffects } from "@/lib/pharma/qualitative-effects";

const { app, update, insert, insertMany, remove, reload, auth } = vi.hoisted(() => ({
  app: vi.fn(), update: vi.fn(), insert: vi.fn(), insertMany: vi.fn(), remove: vi.fn(), reload: vi.fn(), auth: vi.fn(),
}));
vi.mock("@/lib/db/use-app", () => ({ useApp: app }));
vi.mock("@/lib/db/workspace", () => ({
  currentUser: auth, fetchWorkspace: reload, updateRow: update, insertRow: insert, insertRows: insertMany, deleteRow: remove,
  useMutate: () => async (fn: () => Promise<unknown>) => fn(),
}));
vi.mock("@tanstack/react-router", () => ({ Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a> }));

function fixture(): Workspace {
  return { substances: CURATED_MONOGRAPHS.map(m => ({
    id: m.id, user_id: "owner", name: m.name, generic: m.aliases[0], synonyms: m.aliases, brands: [],
    library_slug: m.id, archived: false, demo: false, updated_at: "revision-1", pd_profile: { legacy_note: "Preservar" },
  }) as unknown as SubstanceRow), aliases: [], rules: [], participants: [] } as unknown as Workspace;
}
beforeEach(() => {
  vi.clearAllMocks();
  const ws = fixture();
  app.mockReturnValue({ ws, isLoading: false, ready: true });
  reload.mockResolvedValue(ws);
  auth.mockResolvedValue({ id: "owner" });
  let n = 0;
  insert.mockImplementation(async (_table: string, row: object) => ({ ...row, id: `insert-${++n}`, updated_at: `insert-revision-${n}` }));
  insertMany.mockImplementation(async (_table: string, rows: object[]) => rows.map(row => ({ ...row, id: `part-${++n}`, updated_at: `part-revision-${n}` })));
  update.mockImplementation(async (table: string, id: string, patch: object) => ({ ...(table === "substances" ? ws.substances.find(s => s.id === id) : {}), ...patch, id, updated_at: `saved-${++n}` }));
});
afterEach(cleanup);

it("mostra o pacote pesquisado e suas fontes sem qualquer gravação ou consulta de autenticação automática", () => {
  render(<ClinicalKnowledgePanel/>);
  expect(screen.getByRole("heading", { name: "Conhecimento farmacológico pesquisado" })).toBeInTheDocument();
  expect(screen.getByText("73")).toBeInTheDocument();
  expect(screen.getByText("15/15")).toBeInTheDocument();
  expect(screen.getByText("trios com regra própria e tipo de evidência explícito")).toBeInTheDocument();
  expect(screen.getByText(/metadona–clonazepam.*não foi quantificado/)).toBeInTheDocument();
  expect(screen.getAllByRole("link", { hidden: true }).some(a => a.getAttribute("href")?.includes("pubmed.ncbi.nlm.nih.gov/12755456"))).toBe(true);
  expect(update).not.toHaveBeenCalled(); expect(insert).not.toHaveBeenCalled(); expect(auth).not.toHaveBeenCalled(); expect(reload).not.toHaveBeenCalled();
});

it("um clique aplica seis fichas e dezessete regras; bloqueia submissão duplicada no mesmo evento", async () => {
  render(<ClinicalKnowledgePanel/>);
  const button = screen.getByRole("button", { name: "Aplicar pacote revisado às minhas fichas" });
  act(() => { button.click(); button.click(); });
  await waitFor(() => expect(screen.getByText(/6 fichas PD preenchidas; 17 regras criadas/)).toBeInTheDocument());
  expect(auth).toHaveBeenCalledTimes(1);
  expect(insert).toHaveBeenCalledTimes(17);
  expect(insert.mock.calls.every(([table, row]) => table === "interaction_rules" && row.archived === true)).toBe(true);
  expect(update.mock.calls.filter(([table]) => table === "substances")).toHaveLength(6);
  expect(update.mock.calls.filter(([table, , patch]) => table === "interaction_rules" && patch.archived === false)).toHaveLength(17);
  expect(remove).not.toHaveBeenCalled();
});

it("salva a referência PD nullable preservando campos anteriores sem criar zeros fictícios", async () => {
  const row = fixture().substances[0]!;
  render(<QualitativeEffectsEditor s={row}/>);
  expect(screen.getByLabelText("Intensidade qualitativa de Ansiólise")).toHaveValue(null);
  fireEvent.click(screen.getByRole("button", { name: "Salvar efeitos qualitativos" }));
  await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
  const [table, id, patch, revision] = update.mock.calls[0]!;
  expect([table, id, revision]).toEqual(["substances", row.id, "revision-1"]);
  expect(patch.pd_profile.legacy_note).toBe("Preservar");
  expect(readQualitativeEffects(patch.pd_profile)).toHaveLength(11);
  expect(readQualitativeEffects(patch.pd_profile)!.every(e => e.intensity === null)).toBe(true);
});

it("preserva zero, metadados e rascunho qualitativo durante refresh e usa a revisão capturada", async () => {
  const effect = { ...CURATED_MONOGRAPHS[0]!.effects[0]!, intensity: 0, extra_personal: { note: "Minha nota" } };
  const row = { ...fixture().substances[0]!, pd_profile: { legacy_note: "Preservar", qualitative_effects: [effect, { opaque_legacy: true }] } } as unknown as SubstanceRow;
  update.mockRejectedValue(new Error("CAS conflict"));
  const view = render(<QualitativeEffectsEditor s={row}/>);
  fireEvent.change(screen.getByLabelText("Mecanismo de Ansiólise"), { target: { value: "Meu mecanismo" } });
  view.rerender(<QualitativeEffectsEditor s={{ ...row, updated_at: "revision-2" }}/>);
  expect(screen.getByLabelText("Mecanismo de Ansiólise")).toHaveValue("Meu mecanismo");
  expect(screen.getByLabelText("Intensidade qualitativa de Ansiólise")).toHaveValue(0);
  fireEvent.click(screen.getByRole("button", { name: "Salvar efeitos qualitativos" }));
  await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
  const [, , patch, revision] = update.mock.calls[0]!;
  expect(revision).toBe("revision-1");
  expect(patch.pd_profile.qualitative_effects).toContainEqual({ opaque_legacy: true });
  expect(readQualitativeEffects(patch.pd_profile)?.[0]).toMatchObject({ intensity: 0, mechanism: "Meu mecanismo", extra_personal: { note: "Minha nota" } });
  expect(screen.getByLabelText("Mecanismo de Ansiólise")).toHaveValue("Meu mecanismo");
});

it("uma lista pessoal explicitamente vazia não readiciona o pacote ao abrir o editor", () => {
  const row = { ...fixture().substances[0]!, pd_profile: { qualitative_effects: [] } };
  render(<QualitativeEffectsEditor s={row}/>);
  expect(screen.getByText(/Nenhum efeito qualitativo cadastrado/)).toBeInTheDocument();
  expect(screen.queryByLabelText("Intensidade qualitativa de Ansiólise")).toBeNull();
  expect(screen.getByRole("button", { name: "Salvar efeitos qualitativos" })).toBeDisabled();
});
