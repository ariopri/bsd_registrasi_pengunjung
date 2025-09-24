import RoutesElement from "./routes";
import { SonnerToaster } from "./components/ui/sonner";

export default function App() {
  return (
    <>
      <RoutesElement />
      <SonnerToaster richColors position="top-right" />
    </>
  );
}
