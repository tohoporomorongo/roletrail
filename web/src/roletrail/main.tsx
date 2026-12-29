import "@fontsource-variable/inter";
import { lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { createTheme, ThemeProvider, CssBaseline } from "@mui/material";
import { createClient, Tracker } from "./tracker/Tracker";
import "./styles.css";
import "./tracker/tracker.css";

// Sample data stays in the demo and never reaches a real account.
const Demo = lazy(() =>
  import("./Workspace").then((m) => ({ default: m.Workspace })),
);
const demo = new URLSearchParams(location.search).has("demo");

const theme = createTheme({
  palette: {
    mode: "dark",
    primary: { main: "#68e2bc", contrastText: "#0b2b21" },
    background: { default: "#101315", paper: "#191d21" },
    text: { primary: "#f1f4f7", secondary: "#99a3ad" },
    divider: "#2b3035",
  },
  shape: { borderRadius: 10 },
  typography: {
    fontFamily: '"Inter Variable",sans-serif',
    fontSize: 13,
    button: { textTransform: "none", fontWeight: 580 },
  },
  components: {
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: { root: { padding: "8px 14px" } },
    },
    MuiMenuItem: {
      styleOverrides: { root: { "&.Mui-selected": { color: "#74e8c2" } } },
    },
    MuiPaper: { styleOverrides: { root: { backgroundImage: "none" } } },
    MuiMenu: {
      defaultProps: {
        slotProps: {
          paper: {
            sx: {
              border: "1px solid #363c42",
              mt: 0.6,
              p: 0.5,
              boxShadow: "0 12px 35px #0005",
              "& .MuiMenuItem-root": { borderRadius: "6px" },
            },
          },
        },
      },
    },
    MuiTooltip: {
      defaultProps: { arrow: true },
      styleOverrides: {
        tooltip: { background: "#38434a", fontSize: 12 },
        arrow: { color: "#38434a" },
      },
    },
    MuiOutlinedInput: {
      styleOverrides: {
        root: {
          fontSize: 13,
          background: "#1a1f23",
          "& fieldset": { borderColor: "#343a40" },
        },
      },
    },
  },
});

createRoot(document.getElementById("root")!).render(
  <ThemeProvider theme={theme}>
    <CssBaseline />
    {demo ? (
      <Suspense fallback={null}>
        <Demo />
      </Suspense>
    ) : (
      <Tracker client={createClient()} />
    )}
  </ThemeProvider>,
);
