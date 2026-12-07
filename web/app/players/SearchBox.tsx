// The exact-name lookup box: a plain GET form to /players (works without script). /players turns a valid name into
// /players/<name>; there is no prefix search, no list and no suggestion, on purpose.
export default function SearchBox({ value = '' }: { value?: string }) {
  return (
    <form action="/players" method="get" className="flex flex-wrap items-center gap-2">
      <label htmlFor="player-name" className="sr-only">Exact character name</label>
      <input id="player-name" name="name" type="text" defaultValue={value} maxLength={24} autoComplete="off" spellCheck={false}
        placeholder="Exact character name"
        className="min-h-11 w-56 max-w-full rounded border border-border bg-bg px-3 text-sm text-text focus:outline-none focus:ring-2 focus:ring-blue" />
      <button type="submit"
        className="inline-flex min-h-11 items-center justify-center rounded bg-blue px-5 text-sm font-medium text-bg hover:opacity-90 focus-visible:ring-2 focus-visible:ring-blue">
        Look up
      </button>
    </form>
  );
}
