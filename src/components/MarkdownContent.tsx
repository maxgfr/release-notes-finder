import { memo, useMemo, useState } from "react";
import { Box, Button, Heading } from "@chakra-ui/react";
import ChakraUIRenderer from "chakra-ui-markdown-renderer";
import ReactMarkdown from "react-markdown";
import rehypeRaw from "rehype-raw";
import rehypeSanitize from "rehype-sanitize";
import remarkGfm from "remark-gfm";
import { resolveMarkdownUrl, splitMarkdown } from "../domain/markdown";
const components = ChakraUIRenderer();
function MarkdownContent({ body, baseUrl }: { body: string; baseUrl: string }) {
  const [whole, setWhole] = useState(false);
  const [first, rest] = useMemo(() => splitMarkdown(body), [body]);
  return (
    <Box
      maxW="75ch"
      overflowWrap="anywhere"
      sx={{
        "pre, table": { maxWidth: "100%", overflowX: "auto" },
        table: { display: "block" },
        // Inline code is an inline block: without a limit, one long word is as wide as it is long.
        "img, code": { maxWidth: "100%" },
        a: { textDecoration: "underline", textUnderlineOffset: "0.15em" },
      }}
    >
      <ReactMarkdown
        components={{
          ...components,
          h1: ({ children }) => (
            <Heading as="h3" size="lg" mt={6} mb={3}>
              {children}
            </Heading>
          ),
          h2: ({ children }) => (
            <Heading as="h4" size="md" mt={5} mb={3}>
              {children}
            </Heading>
          ),
          a: ({ href, children }) => {
            const target = resolveMarkdownUrl(href || "", baseUrl);
            return target ? (
              <a href={target} target="_blank" rel="noopener noreferrer">
                {children}
              </a>
            ) : (
              <span>{children}</span>
            );
          },
          img: ({ src, alt }) => (
            <img
              src={resolveMarkdownUrl(src || "", baseUrl, true) || undefined}
              alt={alt || ""}
              loading="lazy"
              referrerPolicy="no-referrer"
            />
          ),
        }}
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeRaw, rehypeSanitize]}
      >
        {whole ? body : first}
      </ReactMarkdown>
      {rest > 0 && !whole && (
        <Button mt={6} onClick={() => setWhole(true)}>
          Show older entries ({Math.ceil(rest / 1000).toLocaleString("en-US")}{" "}
          KB more)
        </Button>
      )}
    </Box>
  );
}
// Parsing a long document again for each key typed in the search box would freeze the page.
export default memo(MarkdownContent);
