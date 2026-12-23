import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SOURCE_CHOICES, canonicalApiUrl } from "@/lib/sources";
import { approveApi } from "@/lib/sources/trust";
import { navigate } from "@/lib/url-state";

const BUILT_IN = "built-in";
const CUSTOM = "custom";

/** Switches data source and starts over, since types, pages and records differ between sources. */
export function switchSource(api: string | null) {
  navigate({ api, type: null, page: 1, sort: "", q: "", detail: null });
}

/** Chooses where the data comes from: the built-in dataset, a known API, or any SWAPI-compatible address. */
export function SourcePicker({ api }: { api: string | null }) {
  const known = SOURCE_CHOICES.some(choice => choice.param === api);
  const [editing, setEditing] = useState(!known);
  const [address, setAddress] = useState(known ? "" : (api ?? ""));
  const [invalid, setInvalid] = useState(false);
  const value = editing || !known ? CUSTOM : (api ?? BUILT_IN);
  const labelId = useId();
  const hintId = useId();

  const connect = (event: React.FormEvent) => {
    event.preventDefault();
    const url = canonicalApiUrl(address);
    if (url === null) return setInvalid(true);
    setInvalid(false);
    // Typing an address and connecting to it is the reader's own choice of source.
    approveApi(url);
    switchSource(url);
  };

  return (
    <div className="flex flex-col items-stretch gap-2 sm:items-end">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <span id={labelId} className="whitespace-nowrap">Data from</span>
        <Select
          value={value}
          onValueChange={next => {
            setEditing(next === CUSTOM);
            if (next !== CUSTOM) switchSource(next === BUILT_IN ? null : next);
          }}
        >
          <SelectTrigger className="w-56 text-foreground" aria-labelledby={labelId}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {SOURCE_CHOICES.map(choice => (
              <SelectItem key={choice.param ?? BUILT_IN} value={choice.param ?? BUILT_IN} title={choice.hint}>
                {choice.label}
              </SelectItem>
            ))}
            <SelectItem value={CUSTOM}>Another API…</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {value === CUSTOM && (
        <form onSubmit={connect} className="flex w-full flex-col gap-1 sm:w-96">
          <div className="flex gap-2">
            <Input
              type="url"
              name="api"
              spellCheck={false}
              value={address}
              onChange={event => setAddress(event.target.value)}
              placeholder="https://swapi.py4e.com/api"
              aria-label="Address of a SWAPI-compatible API"
              aria-invalid={invalid}
              aria-describedby={hintId}
              autoFocus={editing && known}
            />
            <Button type="submit">Connect</Button>
          </div>
          <p id={hintId} aria-live="polite" className={invalid ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
            {invalid ? "Enter a full address starting with http:// or https://, without a query string." : "Any API with SWAPI's routes works. It must allow requests from other sites (CORS)."}
          </p>
        </form>
      )}
    </div>
  );
}
