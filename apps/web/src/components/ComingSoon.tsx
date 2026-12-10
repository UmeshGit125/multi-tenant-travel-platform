import { Container, PageHeader, SearchPanel, ResultsLayout, FilterPanel, GhostCard, Field, Input, Select, Checkbox, Textarea, Badge, LinkButton } from "@wl/ui";

type Kind = "flights" | "trains" | "planner";

const COPY: Record<Kind, { title: string; testId: string; intro: string; panel: string; results: string; filters: string[]; filterTitle: string }> = {
  flights: { title: "Flights", testId: "module-flights", intro: "Flight search and booking are coming soon.", panel: "Flight search (not available yet)", results: "Flight results will appear here once search opens.", filters: ["Direct flights only", "Checked baggage included", "Refundable fares"], filterTitle: "Filters" },
  trains: { title: "Trains", testId: "module-trains", intro: "Train search and booking are coming soon.", panel: "Train search (not available yet)", results: "Train results will appear here once search opens.", filters: ["Direct trains only", "Seat reservation included", "Flexible tickets"], filterTitle: "Filters" },
  planner: { title: "Trip planner", testId: "module-planner", intro: "The trip planner is coming soon.", panel: "Trip planner (not available yet)", results: "Your suggested itinerary will appear here once the planner opens.", filters: ["Relaxed pace", "Family friendly", "Food and culture"], filterTitle: "Preferences" },
};

/** Phase 1 stub: shows the shape of the finished page with every control disabled. No search, no data, no booking. */
export function ComingSoon({ kind, brand }: { kind: Kind; brand: string }) {
  const c = COPY[kind];
  const reasonId = `${kind}-reason`;
  const reason = <><Badge tone="soon">Coming soon</Badge><span>{c.intro.replace(/\.$/, "")} on {brand}. These controls are switched off and nothing you enter is sent anywhere.</span></>;
  return (
    <div data-testid={c.testId}>
      <PageHeader eyebrow="Coming soon" title={c.title} description={`${c.intro} This page previews the layout; no prices or availability are shown.`} />
      <Container>
        <SearchPanel label={c.panel} disabled reason={reason} reasonId={reasonId}>
          {kind === "flights" && <>
            <Field id="fl-from" label="From"><Input placeholder="City or airport" /></Field>
            <Field id="fl-to" label="To"><Input placeholder="City or airport" /></Field>
            <Field id="fl-dep" label="Depart"><Input type="date" /></Field>
            <Field id="fl-ret" label="Return"><Input type="date" /></Field>
            <Field id="fl-pax" label="Travellers"><Select defaultValue="1"><option value="1">1 traveller</option></Select></Field>
          </>}
          {kind === "trains" && <>
            <Field id="tr-from" label="From station"><Input placeholder="Station" /></Field>
            <Field id="tr-to" label="To station"><Input placeholder="Station" /></Field>
            <Field id="tr-date" label="Date"><Input type="date" /></Field>
            <Field id="tr-pax" label="Passengers"><Select defaultValue="1"><option value="1">1 passenger</option></Select></Field>
          </>}
          {kind === "planner" && <>
            <Field id="pl-dest" label="Destination"><Input placeholder="Where to?" /></Field>
            <Field id="pl-start" label="Start date"><Input type="date" /></Field>
            <Field id="pl-end" label="End date"><Input type="date" /></Field>
            <Field id="pl-notes" label="What do you enjoy?"><Textarea rows={1} placeholder="Interests" style={{ minHeight: "2.75rem" }} /></Field>
          </>}
          <button type="submit" className="wl-btn" disabled aria-disabled="true" aria-describedby={reasonId} data-testid={`${kind}-search-disabled`}>{kind === "planner" ? "Plan trip" : "Search"}</button>
        </SearchPanel>
        <ResultsLayout filters={
          <FilterPanel title={c.filterTitle}>
            <fieldset className="wl-fieldset" disabled aria-describedby={reasonId}>
              <legend>{kind === "planner" ? "Style" : "Options"}</legend>
              {c.filters.map((f) => <Checkbox key={f} label={f} />)}
            </fieldset>
            {kind !== "planner" && <Field id={`${kind}-sort`} label="Sort by"><Select disabled defaultValue="none"><option value="none">Available when search opens</option></Select></Field>}
          </FilterPanel>
        }>
          <div className="wl-card wl-card--surface" data-testid={`${kind}-empty`}>
            <h2 style={{ fontSize: "1.15rem" }}>Nothing to show yet</h2>
            <p className="wl-muted" style={{ marginBottom: ".75rem" }}>{c.results} We will not show prices or availability until this is live.</p>
            <div className="wl-row"><LinkButton href="/signup" variant="secondary" size="sm">Create an account</LinkButton></div>
          </div>
          <p className="wl-sr">Outline of where results will be listed.</p>
          <GhostCard /><GhostCard />
        </ResultsLayout>
      </Container>
    </div>
  );
}
