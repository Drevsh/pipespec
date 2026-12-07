import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { parseFrontmatter } from '../utils/markdownParser';

export function MarkdownPreview({ markdown }: { markdown: string }) {
  const parsed = parseFrontmatter(markdown);
  return (
    <div data-testid="rendered-markdown" className="space-y-3 break-words text-sm leading-relaxed text-slate-800 dark:text-slate-200">
      {parsed.hasFrontmatter && (
        <details className="rounded border border-slate-200 dark:border-slate-700">
          <summary className="cursor-pointer px-3 py-2 text-xs font-medium">Frontmatter</summary>
          <pre className="overflow-auto whitespace-pre-wrap border-t border-slate-200 p-3 font-mono text-xs dark:border-slate-700">{parsed.rawYaml}</pre>
        </details>
      )}
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        skipHtml
        components={{
          h1: ({ children }) => <h1 className="mt-4 text-xl font-bold">{children}</h1>,
          h2: ({ children }) => <h2 className="mt-4 border-b border-slate-200 pb-1 text-lg font-semibold dark:border-slate-700">{children}</h2>,
          h3: ({ children }) => <h3 className="mt-3 text-base font-semibold">{children}</h3>,
          p: ({ children }) => <p className="my-2">{children}</p>,
          ul: ({ children }) => <ul className="my-2 list-disc space-y-1 pl-6">{children}</ul>,
          ol: ({ children }) => <ol className="my-2 list-decimal space-y-1 pl-6">{children}</ol>,
          blockquote: ({ children }) => <blockquote className="my-2 border-l-4 border-slate-300 pl-3 dark:border-slate-600">{children}</blockquote>,
          pre: ({ children }) => <pre className="my-2 overflow-auto rounded bg-slate-100 p-3 font-mono text-xs dark:bg-slate-800">{children}</pre>,
          code: ({ children, className }) => <code className={`${className || ''} font-mono text-xs`}>{children}</code>,
          table: ({ children }) => <div className="my-2 overflow-x-auto"><table className="w-full border-collapse text-left text-xs">{children}</table></div>,
          th: ({ children }) => <th className="border border-slate-300 p-2 dark:border-slate-700">{children}</th>,
          td: ({ children }) => <td className="border border-slate-300 p-2 dark:border-slate-700">{children}</td>,
          a: ({ href, children }) => <a href={href} target="_blank" rel="noopener noreferrer" className="text-blue-700 underline dark:text-blue-400">{children}</a>,
          img: ({ alt }) => <span title="Images are not loaded in previews" className="text-slate-500">[Image: {alt || 'untitled'}; not loaded]</span>,
          hr: () => <hr className="my-3 border-slate-200 dark:border-slate-700" />,
        }}
      >
        {parsed.hasFrontmatter ? parsed.body : markdown}
      </ReactMarkdown>
    </div>
  );
}
