import { useEffect, useState } from "react";

type Revision = { id: string; updated_at: string };

/** A workspace refresh may update pristine fields, but never replace an open draft. */
export function useVersionedDraft<T extends Revision>(row: T) {
  const [baseline, setBaseline] = useState(row);
  const [draft, setDraft] = useState(row);
  const dirty = JSON.stringify(draft) !== JSON.stringify(baseline);
  useEffect(() => {
    if (row.id !== baseline.id || !dirty) {
      setBaseline(row);
      setDraft(row);
    }
    // The effect observes server revisions; typing must not reset the draft.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [row.id, row.updated_at]);
  const accept = (saved: T) => { setBaseline(saved); setDraft(saved); };
  return { draft, setDraft, baseline, dirty, revision: baseline.updated_at,
    stale: row.id === baseline.id && row.updated_at !== baseline.updated_at,
    accept, reload: () => accept(row) };
}
