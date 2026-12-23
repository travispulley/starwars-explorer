import "./index.css";
import { Suspense, use } from "react";
import { Github } from "lucide-react";
import { Explorer, LoadError, loadSourceInfo } from "@/components/Explorer";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { SourcePicker } from "@/components/SourcePicker";
import { resolveSource, type DataSource } from "@/lib/sources";
import { useUrlState } from "@/lib/url-state";

const REPOSITORY = "https://github.com/travispulley/starwars-explorer";

export function App() {
  const url = useUrlState();
  const source = resolveSource(url.api);

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-6xl flex-col px-4 py-8 sm:px-6">
      <header className="mb-8 flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
        <div>
          <h1 className="text-4xl leading-none font-extrabold tracking-tight text-crawl sm:text-5xl">Star Wars Explorer</h1>
          <p className="mt-3 max-w-xl text-hologram">Every film and series, and the people, worlds, species and ships of a galaxy far, far away.</p>
        </div>
        <SourcePicker key={url.api ?? ""} api={url.api} />
      </header>

      <div className="flex-1">
        <ErrorBoundary
          resetKey={source.id}
          fallback={(error, retry) => <LoadError source={source} what="this data source" error={error} retry={retry} usingBuiltIn={url.api === null} />}
        >
          <Suspense fallback={<LoadingSkeleton />}>
            <Explorer source={source} url={url} />
          </Suspense>
        </ErrorBoundary>
      </div>

      <footer className="mt-12 border-t pt-6 text-sm text-muted-foreground">
        <ErrorBoundary resetKey={source.id} fallback={() => null}>
          <Suspense fallback={null}>
            <SourceLine source={source} builtIn={url.api === null} />
          </Suspense>
        </ErrorBoundary>
        <p className="mt-2 max-w-3xl">
          An unofficial fan project, not affiliated with or endorsed by Lucasfilm or Disney. Star Wars and its names are trademarks of Lucasfilm Ltd.
        </p>
        <a href={REPOSITORY} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex items-center gap-1.5 underline underline-offset-4 hover:text-foreground">
          <Github className="size-3.5" aria-hidden="true" />
          Source code and dataset on GitHub
        </a>
      </footer>
    </div>
  );
}

/** Says where the records on screen come from and under what terms. */
function SourceLine({ source, builtIn }: { source: DataSource; builtIn: boolean }) {
  const info = use(loadSourceInfo(source));
  return (
    <p className="max-w-3xl">
      Data: {info.description}.
      {builtIn && (
        <>
          {" "}
          Compiled from{" "}
          <a href="https://www.wikidata.org/" target="_blank" rel="noopener noreferrer" className="underline underline-offset-4 hover:text-foreground">
            Wikidata
          </a>{" "}
          (CC0) and the{" "}
          <a href="https://github.com/Juriy/swapi" target="_blank" rel="noopener noreferrer" className="underline underline-offset-4 hover:text-foreground">
            SWAPI
          </a>{" "}
          dataset (BSD).{" "}
          <a href={`${REPOSITORY}/tree/master/data#readme`} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4 hover:text-foreground">
            How it is built
          </a>
          .
        </>
      )}
    </p>
  );
}

export default App;
