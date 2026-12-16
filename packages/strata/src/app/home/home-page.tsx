import { compileMdx } from "../../content/mdx";
import type { Source } from "../../content/source";
import { createMdxComponents } from "../../components/registry";
import { homeComponents } from "./home-components";

/** The homepage is authored in content/index.mdx using the same component system as documents. */
export async function HomePage({ source }: { source: Source }) {
  const home = source.home;
  if (!home) {
    return (
      <div className="mx-auto max-w-[44rem] px-6 py-24">
        <h1 className="text-3xl font-semibold tracking-tight">{source.project.config.name}</h1>
        <p className="mt-3 text-muted">Add content/index.mdx to customise this page.</p>
      </div>
    );
  }
  const Content = await compileMdx(source, home);
  const components = { ...createMdxComponents({ source, doc: home }), ...homeComponents({ source, doc: home }) };
  return (
    <div className="home">
      <Content components={components} />
    </div>
  );
}
