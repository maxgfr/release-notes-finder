import { ComponentType, useEffect, useState } from "react";
import { Box, Button, Spinner, Text } from "@chakra-ui/react";
export const Loading = ({ label = "Loading…" }: { label?: string }) => (
  <Text role="status" py={4}>
    <Spinner size="sm" mr={2} />
    {label}
  </Text>
);
/**
 * A part of the app fetched when it is first shown.
 *
 * Offline, or just after a deploy that replaced its file, that fails. Thrown
 * from React.lazy, the error took the whole page with it; here it is said in
 * place of the part, with a way to try again.
 */
export function deferred<P extends object>(
  load: () => Promise<{ default: ComponentType<P> }>,
  label?: string,
) {
  let loaded: ComponentType<P> | undefined;
  return function Deferred(props: P) {
    const [Part, setPart] = useState(() => loaded);
    const [failed, setFailed] = useState(false);
    const [attempt, setAttempt] = useState(0);
    useEffect(() => {
      if (loaded) {
        setPart(() => loaded);
        return;
      }
      let shown = true;
      setFailed(false);
      load().then(
        (module) => {
          loaded = module.default;
          if (shown) setPart(() => loaded);
        },
        () => {
          if (shown) setFailed(true);
        },
      );
      return () => {
        shown = false;
      };
    }, [attempt]);
    if (Part) return <Part {...props} />;
    if (!failed) return <Loading label={label} />;
    return (
      <Box py={4}>
        <Text role="alert" mb={3}>
          This part of the app could not be loaded. Check your connection and
          try again, or reload the page.
        </Text>
        <Button onClick={() => setAttempt((value) => value + 1)}>
          Load it again
        </Button>
      </Box>
    );
  };
}
