import {
  Fragment,
  memo,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Check, Copy } from "lucide-react";
import { marked, type Token, type Tokens } from "marked";

// Only render known React elements. Never insert model HTML or fetch embedded images.
function renderTokens(tokens: Token[] = []): ReactNode {
  return tokens.map((token, i) => (
    <Fragment key={i}>{renderToken(token)}</Fragment>
  ));
}

function tableCell(cell: Tokens.TableCell, index: number) {
  const Cell = cell.header ? "th" : "td";
  return (
    <Cell
      key={index}
      scope={cell.header ? "col" : undefined}
      style={{ textAlign: cell.align ?? "left" }}
    >
      {renderTokens(cell.tokens)}
    </Cell>
  );
}

function renderToken(token: Token): ReactNode {
  switch (token.type) {
    case "space":
    case "def":
      return null;
    case "heading": {
      const Heading = token.depth <= 2 ? "h3" : token.depth === 3 ? "h4" : "h5";
      return <Heading>{renderTokens(token.tokens)}</Heading>;
    }
    case "paragraph":
      return <p>{renderTokens(token.tokens)}</p>;
    case "text":
      return token.tokens ? renderTokens(token.tokens) : token.text;
    case "escape":
    case "image":
      return token.text;
    case "strong":
      return <strong>{renderTokens(token.tokens)}</strong>;
    case "em":
      return <em>{renderTokens(token.tokens)}</em>;
    case "del":
      return <del>{renderTokens(token.tokens)}</del>;
    case "br":
      return <br />;
    case "html":
      return /^<br\s*\/?\s*>$/i.test(token.raw) ? <br /> : token.raw;
    case "hr":
      return <hr />;
    case "codespan":
      return <code>{token.text}</code>;
    case "code":
      return (
        <pre>
          <code>{token.text}</code>
        </pre>
      );
    case "blockquote":
      return <blockquote>{renderTokens(token.tokens)}</blockquote>;
    case "link": {
      const label = renderTokens(token.tokens);
      if (!/^https?:\/\//i.test(token.href)) return label;
      return (
        <a href={token.href} target="_blank" rel="noopener noreferrer">
          {label}
        </a>
      );
    }
    case "list": {
      const items = token.items.map((item: Tokens.ListItem, i: number) => (
        <li key={i}>
          {item.task && (
            <input type="checkbox" disabled checked={item.checked} />
          )}
          {renderTokens(item.tokens)}
        </li>
      ));
      return token.ordered ? (
        <ol start={token.start === "" ? undefined : token.start}>{items}</ol>
      ) : (
        <ul>{items}</ul>
      );
    }
    case "table":
      return (
        <div
          className="ads-answer-table"
          role="region"
          aria-label="Tabla de la respuesta"
          tabIndex={0}
        >
          <table>
            <thead>
              <tr>{token.header.map(tableCell)}</tr>
            </thead>
            <tbody>
              {token.rows.map((row: Tokens.TableCell[], i: number) => (
                <tr key={i}>{row.map(tableCell)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    default:
      return token.raw;
  }
}

export function formatAnswer(text: string) {
  try {
    return renderTokens(marked.lexer(text, { gfm: true, breaks: true }));
  } catch {
    return <div style={{ whiteSpace: "pre-wrap" }}>{text}</div>;
  }
}

function CopyAnswer({
  content,
}: {
  content: React.RefObject<HTMLDivElement | null>;
}) {
  const [feedback, setFeedback] = useState("");
  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(""), 2400);
    return () => clearTimeout(timer);
  }, [feedback]);

  async function copy() {
    if (!content.current) return;
    try {
      await navigator.clipboard.writeText(content.current.innerText);
      setFeedback("Copiado");
    } catch {
      setFeedback("Selecciona el texto para copiarlo");
    }
  }

  return (
    <button
      className="ads-answer-copy"
      type="button"
      onClick={copy}
      aria-label="Copiar respuesta"
      title="Copiar respuesta"
    >
      {feedback === "Copiado" ? <Check size={15} /> : <Copy size={15} />}
      <span aria-live="polite">{feedback || "Copiar"}</span>
    </button>
  );
}

export const ChatAnswer = memo(function ChatAnswer({ text }: { text: string }) {
  const content = useRef<HTMLDivElement>(null);
  return (
    <article className="ads-answer" aria-label="Respuesta del asistente">
      <div className="ads-answer-body" ref={content}>
        {formatAnswer(text)}
      </div>
      <CopyAnswer content={content} />
    </article>
  );
});
