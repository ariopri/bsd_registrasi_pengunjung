import { lazy, Suspense } from "react";
import { useRoutes } from "react-router-dom";
import { RequireAuth, PublicOnly } from "./route-guards";
import { FourSquare } from "react-loading-indicators";

const HomePage = lazy(() => import("../Pages/HomePage/HomePage"));
const GuestRegistrationForm = lazy(
  () => import("../Pages/Guest/GuestRegistrationForm")
);

function RoutesElement() {
  const element = useRoutes([
    {
      element: <PublicOnly />,
      children: [{ path: "/", element: <HomePage /> }],
    },
    {
      element: <RequireAuth />,
      children: [{ path: "/guest-form", element: <GuestRegistrationForm /> }],
    },
  ]);

  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center h-screen">
          <FourSquare color="#499ee0" size="medium" text="" textColor="" />
        </div>
      }
    >
      {element}
    </Suspense>
  );
}

export default RoutesElement;
