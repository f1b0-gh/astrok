import { createSignal, For, Show, onSettled, createMemo } from 'solid-js';
import type { Edition, Trace, Query } from '@astrokjs/semantic';
import type { explorer } from '../client/explore.js';
import '../styles/explorer.css';

type Result = { edition: Edition; trace?: Trace; status: string };
export default function Explorer(props: { edition: Edition }) {
  const [active, setActive] = createSignal(false);
  const [selected, setSelected] = createSignal(() => props.edition.claims[0]?.id ?? '');
  const [direction, setDirection] = createSignal<'in' | 'out' | 'both'>('both');
  const [predicate, setPredicate] = createSignal('');
  const [result, setResult] = createSignal<Result>();
  const predicates = createMemo(() => [
    ...new Set(props.edition.links.map((link) => link.predicate)),
  ]);
  const current = createMemo(() => (result()?.edition === props.edition ? result() : undefined));
  let client: ReturnType<typeof explorer> | undefined;
  let revision = 0;
  function dispose() {
    revision++;
    client?.dispose();
    client = undefined;
  }
  onSettled(() => {
    window.addEventListener('pagehide', dispose);
    return () => {
      window.removeEventListener('pagehide', dispose);
      dispose();
    };
  });
  async function request() {
    const edition = props.edition;
    const version = ++revision;
    const query: Query = {
      layer: 'claims',
      start: selected(),
      direction: direction(),
      maxDepth: 1,
      ...(predicate() ? { predicate: predicate() } : {}),
    };
    setActive(true);
    setResult({ edition, status: 'Looking up evidence…' });
    try {
      const module = await import('../client/explore.js');
      if (version !== revision || edition !== props.edition) return;
      client ??= module.explorer();
      const trace = await client.walk(edition, query);
      if (version !== revision || edition !== props.edition) return;
      setResult({
        edition,
        trace,
        status: trace.steps.length + ' connections · ' + trace.stopReason.replaceAll('_', ' '),
      });
    } catch {
      if (version === revision && edition === props.edition)
        setResult({ edition, status: 'Exploration unavailable. Use the citations above.' });
    }
  }
  return (
    <section class="explorer" aria-label="Explore evidence">
      <h2>Explore evidence</h2>
      <p>Follow the relationships recorded in this edition.</p>
      <Show when={active()}>
        <div class="filters">
          <label>
            Claim
            <select value={selected()} onChange={(event) => setSelected(event.currentTarget.value)}>
              <For each={props.edition.claims}>{(c) => <option value={c.id}>{c.id}</option>}</For>
            </select>
          </label>
          <label>
            Direction
            <select
              value={direction()}
              onChange={(event) => {
                const value = event.currentTarget.value;
                if (value === 'in' || value === 'out' || value === 'both') setDirection(value);
              }}
            >
              <option value="both">Both</option>
              <option value="in">Incoming</option>
              <option value="out">Outgoing</option>
            </select>
          </label>
          <label>
            Relationship
            <select
              value={predicate()}
              onChange={(event) => setPredicate(event.currentTarget.value)}
            >
              <option value="">All</option>
              <For each={predicates()}>{(p) => <option value={p}>{p}</option>}</For>
            </select>
          </label>
        </div>
      </Show>
      <button type="button" onClick={request} disabled={!selected()}>
        {active() ? 'Show connections' : 'Explore'}
      </button>
      <p role="status">{current()?.status}</p>
      <Show when={current()?.trace}>
        {(trace) => (
          <div class="connections">
            <For each={trace().steps}>
              {(step) => {
                const reversed = () =>
                  props.edition.links.some(
                    (link) =>
                      link.from === step.to &&
                      link.to === step.from &&
                      link.predicate === step.label &&
                      props.edition.claims.some(
                        (c) => c.id === link.from && c.sourceId === step.sourceIds[0],
                      ),
                  );
                return (
                  <div class="connection">
                    <a href={'#claim-' + step.from}>{step.from}</a>
                    <span>
                      {step.label}
                      <span aria-hidden="true">{reversed() ? ' ←' : ' →'}</span>
                      <small>{reversed() ? 'Incoming' : 'Outgoing'}</small>
                    </span>
                    <a
                      href={
                        props.edition.anchors.some((a) => a.id === step.to)
                          ? '#source-' +
                            props.edition.anchors.find((a) => a.id === step.to)?.sourceId
                          : '#claim-' + step.to
                      }
                    >
                      {step.to}
                    </a>
                    <For each={step.sourceIds}>{(id) => <a href={'#source-' + id}>Source</a>}</For>
                  </div>
                );
              }}
            </For>
            <For each={trace().gaps}>
              {(gap) => (
                <p>
                  <a href={'#gap-' + gap.id}>{gap.question}</a> · {gap.state}
                </p>
              )}
            </For>
          </div>
        )}
      </Show>
    </section>
  );
}
