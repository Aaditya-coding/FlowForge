import { useEffect, useMemo, useState } from "react";
import { ArrowRight, CalendarDays, Clock3, Mail, Search } from "lucide-react";
import { Link, useParams } from "react-router";
import { CTABand, PageHeader, Section } from "./shared";

type BlogCategory = "Product" | "Engineering" | "Tutorials" | "Hackathon journal";
type Post = {
  slug: string;
  category: BlogCategory;
  title: string;
  excerpt: string;
  date: string;
  readTime: string;
  cover: number;
  lead: string;
  quote: string;
};

export const posts: Post[] = [
  {
    slug: "why-we-built-flowforge",
    category: "Product",
    title: "Why we built FlowForge",
    excerpt:
      "The problem with invisible glue code, and why dependable automation should begin with a graph you can inspect.",
    date: "Date TBD",
    readTime: "5 min read",
    cover: 0,
    lead: "FlowForge began with a simple frustration: useful automations often become hardest to understand at the exact moment they fail.",
    quote:
      "The goal is not to hide complexity. It is to put the useful parts of that complexity where people can see and control them.",
  },
  {
    slug: "designing-a-workflow-graph",
    category: "Engineering",
    title: "Designing a workflow graph",
    excerpt:
      "How nodes, edges, conditions, and validation turn a canvas into something an execution engine can trust.",
    date: "Date TBD",
    readTime: "7 min read",
    cover: 1,
    lead: "A workflow canvas is useful only when its visual model can become a precise, validated structure for execution.",
    quote:
      "A line on the canvas is not decoration. It is an explicit promise about where data and control move next.",
  },
  {
    slug: "retries-without-chaos",
    category: "Engineering",
    title: "Retries without chaos",
    excerpt:
      "Retry policies should help recover temporary failures without hiding what broke or creating duplicate work.",
    date: "Date TBD",
    readTime: "6 min read",
    cover: 2,
    lead: "A retry can recover a temporary service failure, but an unexamined retry can also repeat side effects and make a run harder to explain.",
    quote:
      "Recovery should preserve the failure, the attempt, and the final outcome—not erase the evidence.",
  },
  {
    slug: "from-rules-to-agents",
    category: "Product",
    title: "From rules to agents",
    excerpt:
      "Why FlowForge starts with visible rules before adding tool-using agents and delegated tasks.",
    date: "Date TBD",
    readTime: "6 min read",
    cover: 3,
    lead: "Agents are most useful when they grow from a dependable execution model rather than replacing one with an opaque prompt.",
    quote: "Autonomy earns trust when the plan, tools, hand-offs, and results remain visible.",
  },
  {
    slug: "our-hackathon-build-log",
    category: "Hackathon journal",
    title: "Our hackathon build log",
    excerpt:
      "A transparent look at what sudo MakeUsWin is prototyping now, what is planned, and what remains uncertain.",
    date: "Date TBD",
    readTime: "4 min read",
    cover: 4,
    lead: "This is a student hackathon project, so our most important writing habit is separating the prototype foundation from the future direction.",
    quote:
      "A smaller honest demo is more useful than a larger product story that implies work we have not done.",
  },
  {
    slug: "validating-ai-generated-workflows",
    category: "Tutorials",
    title: "Validating AI-generated workflows",
    excerpt:
      "A practical outline for checking generated nodes, connections, required fields, and routes before anything runs.",
    date: "Date TBD",
    readTime: "8 min read",
    cover: 5,
    lead: "Plain-English generation can make a workflow faster to start, but generated graphs still need the same structural checks as hand-built ones.",
    quote:
      "Generation proposes the graph. Validation decides whether that graph is ready to become a run.",
  },
];

const categories = ["All", "Product", "Engineering", "Tutorials", "Hackathon journal"] as const;

export function AbstractCover({
  variant,
  title,
  large = false,
}: {
  variant: number;
  title: string;
  large?: boolean;
}) {
  const paths = [
    "M52 188C132 72 219 75 312 170S472 240 570 83",
    "M40 110C145 196 204 42 309 126S448 199 578 76",
    "M71 218C150 104 237 230 315 114S466 72 551 183",
    "M38 163C134 42 211 207 307 92S475 202 582 104",
    "M62 80C161 206 224 52 336 181S489 82 566 166",
    "M45 203C145 62 250 198 336 91S470 220 578 119",
  ];
  return (
    <svg
      className={`blog-cover ${large ? "blog-cover-large" : ""}`}
      viewBox="0 0 620 300"
      role="img"
      aria-label={`Abstract cover for ${title}`}
    >
      <rect width="620" height="300" rx="18" className="cover-bg" />
      <circle
        cx={95 + variant * 11}
        cy={75 + (variant % 2) * 80}
        r="47"
        className="cover-circle-one"
      />
      <circle
        cx={500 - variant * 9}
        cy={205 - (variant % 3) * 34}
        r="72"
        className="cover-circle-two"
      />
      <path d={paths[variant % paths.length]} className="cover-line" />
      {[0, 1, 2, 3].map((index) => (
        <g key={index} transform={`translate(${105 + index * 126} ${132 + (index % 2) * 22})`}>
          <rect width="82" height="46" rx="9" className="cover-node" />
          <circle cx="13" cy="13" r="3" className="cover-node-dot" />
          <path d="M14 28H66M14 34H49" className="cover-node-lines" />
        </g>
      ))}
      <text x="24" y="276">
        FLOWFORGE · PROJECT NOTES · DRAFT
      </text>
    </svg>
  );
}

function PostCard({ post }: { post: Post }) {
  return (
    <article className="blog-card">
      <Link to={`/blog/${post.slug}`} aria-label={`Read ${post.title}`}>
        <AbstractCover variant={post.cover} title={post.title} />
        <div className="blog-card-body">
          <span className="blog-category">{post.category}</span>
          <h2 className="display">{post.title}</h2>
          <p>{post.excerpt}</p>
          <div className="blog-meta">
            <span>
              <CalendarDays size={12} /> {post.date}
            </span>
            <span>
              <Clock3 size={12} /> {post.readTime}
            </span>
          </div>
        </div>
      </Link>
    </article>
  );
}

export function BlogListingPage() {
  const [category, setCategory] = useState<(typeof categories)[number]>("All");
  const [query, setQuery] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const filtered = useMemo(
    () =>
      posts.filter(
        (post) =>
          (category === "All" || post.category === category) &&
          `${post.title} ${post.excerpt}`.toLowerCase().includes(query.toLowerCase()),
      ),
    [category, query],
  );
  const featured = filtered[0];
  return (
    <>
      <PageHeader
        eyebrow="Blog"
        title="Notes from the forge"
        subtitle="Draft product thinking, engineering decisions, tutorials, and an honest journal from the sudo MakeUsWin hackathon build."
        breadcrumb="Blog"
      />
      <Section className="blog-library" labelledby="blog-posts-title">
        <div className="blog-tools">
          <div className="blog-categories" role="group" aria-label="Filter posts by category">
            {categories.map((item) => (
              <button
                key={item}
                className={category === item ? "active" : ""}
                aria-pressed={category === item}
                onClick={() => setCategory(item)}
              >
                {item}
              </button>
            ))}
          </div>
          <div className="blog-search">
            <Search size={16} aria-hidden="true" />
            <label className="sr-only" htmlFor="blog-search">
              Search draft posts
            </label>
            <input
              id="blog-search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search notes…"
            />
          </div>
        </div>
        <p className="eyebrow" id="blog-posts-title">
          Project drafts · Dates not yet set
        </p>
        {featured ? (
          <>
            <article className="featured-post">
              <Link to={`/blog/${featured.slug}`}>
                <AbstractCover variant={featured.cover} title={featured.title} large />
                <div>
                  <span className="blog-category">Featured · {featured.category}</span>
                  <h2 className="display">{featured.title}</h2>
                  <p>{featured.excerpt}</p>
                  <div className="blog-meta">
                    <span>
                      <CalendarDays size={12} /> {featured.date}
                    </span>
                    <span>
                      <Clock3 size={12} /> {featured.readTime}
                    </span>
                  </div>
                  <b>
                    Read draft <ArrowRight size={14} />
                  </b>
                </div>
              </Link>
            </article>
            <div className="blog-grid">
              {filtered.slice(1).map((post) => (
                <PostCard key={post.slug} post={post} />
              ))}
            </div>
          </>
        ) : (
          <div className="blog-empty">
            <span className="bolt">ϟ</span>
            <h2 className="display">No draft matches that search.</h2>
            <button
              onClick={() => {
                setCategory("All");
                setQuery("");
              }}
            >
              Clear filters
            </button>
          </div>
        )}
      </Section>
      <Section className="newsletter-section" labelledby="newsletter-title">
        <div className="newsletter-box">
          <div>
            <Mail size={21} />
            <span>
              <p className="eyebrow">Release updates</p>
              <h2 id="newsletter-title" className="display">
                Notes when there’s something worth sharing.
              </h2>
              <p>
                Email digests are coming soon. Stay tuned for new release notes and engineering
                updates.
              </p>
            </span>
          </div>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              setSubmitted(true);
            }}
          >
            <label className="sr-only" htmlFor="newsletter-email">
              Email address
            </label>
            <input id="newsletter-email" type="email" required placeholder="you@example.com" />
            <button className="button button-primary" type="submit">
              Join the list
            </button>
          </form>
          {submitted && (
            <p className="newsletter-status" role="status">
              Preferences noted for this session. Email newsletter delivery is coming soon.
            </p>
          )}
        </div>
      </Section>
    </>
  );
}

const articleHeadings = [
  { id: "the-problem", label: "The problem" },
  { id: "the-approach", label: "The approach" },
  { id: "a-structured-example", label: "A structured example" },
  { id: "what-comes-next", label: "What comes next" },
];

export function BlogArticlePage() {
  const { slug = "" } = useParams();
  const post = posts.find((item) => item.slug === slug);
  const [progress, setProgress] = useState(0);
  const [active, setActive] = useState(articleHeadings[0].id);
  useEffect(() => {
    const onScroll = () => {
      const article = document.querySelector<HTMLElement>(".article-page");
      if (!article) return;
      const start = article.offsetTop;
      const end = start + article.offsetHeight - window.innerHeight;
      const distance = Math.max(1, end - start);
      setProgress(Math.max(0, Math.min(100, ((window.scrollY - start) / distance) * 100)));
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    const observer = new IntersectionObserver(
      (entries) => entries.forEach((entry) => entry.isIntersecting && setActive(entry.target.id)),
      { rootMargin: "-25% 0px -65%" },
    );
    articleHeadings.forEach(({ id }) => {
      const element = document.getElementById(id);
      if (element) observer.observe(element);
    });
    return () => {
      window.removeEventListener("scroll", onScroll);
      observer.disconnect();
    };
  }, [slug]);

  if (!post) {
    return (
      <Section>
        <div className="blog-missing">
          <span className="bolt">ϟ</span>
          <h1 className="display">That draft is not in the forge.</h1>
          <Link to="/blog">Return to the blog</Link>
        </div>
      </Section>
    );
  }
  const related = posts.filter((item) => item.slug !== post.slug).slice(0, 3);
  return (
    <>
      <div className="reading-progress" aria-hidden="true">
        <span style={{ width: `${progress}%` }} />
      </div>
      <article className="article-page">
        <header className="article-header">
          <div className="container-shell">
            <nav className="article-breadcrumb" aria-label="Breadcrumb">
              <Link to="/">Home</Link>
              <span>/</span>
              <Link to="/blog">Blog</Link>
              <span>/</span>
              <span>{post.title}</span>
            </nav>
            <span className="blog-category">{post.category} · Draft</span>
            <h1 className="display">{post.title}</h1>
            <p>{post.excerpt}</p>
            <div className="blog-meta">
              <span>
                <CalendarDays size={13} /> {post.date}
              </span>
              <span>
                <Clock3 size={13} /> {post.readTime}
              </span>
              <span>By sudo MakeUsWin</span>
            </div>
          </div>
        </header>
        <div className="article-layout container-shell">
          <aside className="article-toc">
            <p>On this page</p>
            {articleHeadings.map((heading) => (
              <a
                key={heading.id}
                className={active === heading.id ? "active" : ""}
                href={`#${heading.id}`}
              >
                {heading.label}
              </a>
            ))}
          </aside>
          <div className="article-body">
            <p className="article-lead">{post.lead}</p>
            <section id="the-problem">
              <h2 className="display">The problem</h2>
              <p>
                Multi-step automation is usually easiest to describe when everything succeeds. The
                harder question is what a person can see when a connection is missing, an external
                service fails, or data takes the wrong branch.
              </p>
              <p>
                For FlowForge, that means treating visibility as part of the product model rather
                than a debugging screen added at the end.
              </p>
            </section>
            <blockquote>{post.quote}</blockquote>
            <section id="the-approach">
              <h2 className="display">The approach</h2>
              <p>
                We begin with a structured graph. Nodes describe focused units of work, edges
                describe order, and conditions make routing explicit. Validation checks that
                structure before the execution engine receives it.
              </p>
              <pre>
                <span>Example</span>
                <code>{`type WorkflowGraph = {\n  nodes: WorkflowNode[]\n  edges: WorkflowEdge[]\n  version: number\n}`}</code>
              </pre>
            </section>
            <section id="a-structured-example">
              <h2 className="display">A structured example</h2>
              <p>
                A support workflow might receive a request, classify its urgency, and route it to an
                alert or log step. The example below is deliberately small enough to inspect.
              </p>
              <pre>
                <span>Sample data</span>
                <code>{`{\n  "nodes": ["webhook", "condition", "alert"],\n  "edges": [\n    { "from": "webhook", "to": "condition" },\n    { "from": "condition", "to": "alert", "when": "urgent" }\n  ]\n}`}</code>
              </pre>
            </section>
            <section id="what-comes-next">
              <h2 className="display">What comes next</h2>
              <p>
                This post is a project draft, not a claim that every described capability is
                complete. The roadmap builds from the visual core into event-driven resilience, then
                toward validated AI generation, agents, and analytics.
              </p>
            </section>
            <div className="article-author">
              <div>MW</div>
              <span>
                <strong>sudo MakeUsWin</strong>
                <p>
                  Four second-year engineering students building FlowForge as a hackathon project.
                </p>
              </span>
            </div>
          </div>
        </div>
      </article>
      <Section className="related-section" labelledby="related-title">
        <div className="section-heading">
          <p className="eyebrow">Continue reading</p>
          <h2 id="related-title" className="display section-title">
            Related posts
          </h2>
        </div>
        <div className="related-grid">
          {related.map((item) => (
            <PostCard key={item.slug} post={item} />
          ))}
        </div>
      </Section>
      <CTABand />
    </>
  );
}
