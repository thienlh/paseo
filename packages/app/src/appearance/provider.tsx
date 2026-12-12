import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useFonts } from "expo-font";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { resolveContentMaxWidth, useAppSettings } from "@/hooks/use-settings";
import { usePluginCatalogStatus } from "@/plugins/registry";
import {
  pluginThemeOption,
  rememberPluginThemeHost,
  resolveContributedTheme,
  snapshotPluginTheme,
  usePluginThemeCatalog,
  type PluginThemeOption,
} from "@/plugins/themes";
import { useHostRegistryLoaded, useHosts } from "@/runtime/host-runtime";
import { PLUGIN_THEME_PREFERENCE } from "@/styles/theme";
import { applyAppearance, applyTheme } from "./apply";
import { AppearanceSystemBars } from "./system-bars";
import { useSystemAccentColor } from "./use-system-accent";

interface ContributedThemes {
  options: PluginThemeOption[];
  selected: PluginThemeOption | null;
  select: (option: PluginThemeOption) => void;
}

const ContributedThemesContext = createContext<ContributedThemes | null>(null);

export function AppearanceProvider({ children }: { children: ReactNode }) {
  const { settings, updateSettings, isLoading } = useAppSettings();
  const [fontsLoaded, fontLoadError] = useFonts({
    Geist: require("../../assets/fonts/Geist-VariableFont.ttf"),
    "Geist Mono": require("../../assets/fonts/GeistMono-VariableFont.ttf"),
  });
  const systemColorScheme = useColorScheme();
  const systemAccent = useSystemAccentColor();
  const [hasAppliedAppearance, setHasAppliedAppearance] = useState(false);
  const usesPluginTheme = settings.theme === PLUGIN_THEME_PREFERENCE;
  const storedSnapshot = usesPluginTheme ? settings.pluginThemeSnapshot : null;
  const options = usePluginThemeCatalog(storedSnapshot);
  const storedCatalogStatus = usePluginCatalogStatus(storedSnapshot?.serverId ?? null);
  const hostRegistryLoaded = useHostRegistryLoaded();
  const hosts = useHosts();
  const storedHostRemoved =
    hostRegistryLoaded &&
    storedSnapshot !== null &&
    !hosts.some((host) => host.serverId === storedSnapshot.serverId);
  const { selected: live, snapshot } = useMemo(
    () =>
      usesPluginTheme
        ? resolveContributedTheme({
            pluginThemeId: settings.pluginThemeId,
            options,
            stored: settings.pluginThemeSnapshot,
            storedHostReady: storedCatalogStatus === "ready",
            storedHostRemoved,
          })
        : { selected: null, snapshot: null },
    [
      options,
      settings.pluginThemeId,
      settings.pluginThemeSnapshot,
      storedCatalogStatus,
      storedHostRemoved,
      usesPluginTheme,
    ],
  );
  // Until a host contributes the theme, the stored snapshot paints the app and names the picker.
  const selected = useMemo(() => {
    if (live) return live;
    return usesPluginTheme && snapshot ? pluginThemeOption(snapshot) : null;
  }, [live, snapshot, usesPluginTheme]);

  useEffect(() => {
    if (snapshot) rememberPluginThemeHost(snapshot);
  }, [snapshot]);

  useEffect(() => {
    if (isLoading || snapshot === settings.pluginThemeSnapshot) return;
    void updateSettings({ pluginThemeSnapshot: snapshot });
  }, [isLoading, snapshot, settings.pluginThemeSnapshot, updateSettings]);

  const appliedSystemAccent = selected ? null : systemAccent;

  const contentMaxWidth = resolveContentMaxWidth(settings);
  useEffect(() => {
    if (isLoading) return;
    applyTheme({
      preference: settings.theme,
      preferredDarkTheme: settings.preferredDarkTheme,
      contributedTheme: selected,
      systemColorScheme,
    });
    applyAppearance({
      uiFontFamily: settings.uiFontFamily,
      monoFontFamily: settings.monoFontFamily,
      uiBaseFontSize: settings.uiBaseFontSize,
      contentFontSize: settings.contentFontSize,
      codeFontSize: settings.codeFontSize,
      contentMaxWidth,
      syntaxTheme: settings.syntaxTheme,
      systemAccent: appliedSystemAccent,
    });
    setHasAppliedAppearance(true);
  }, [
    isLoading,
    selected,
    settings.theme,
    settings.preferredDarkTheme,
    systemColorScheme,
    settings.uiFontFamily,
    settings.monoFontFamily,
    settings.uiBaseFontSize,
    settings.contentFontSize,
    settings.codeFontSize,
    contentMaxWidth,
    settings.syntaxTheme,
    appliedSystemAccent,
  ]);

  const select = useCallback(
    (option: PluginThemeOption) => {
      rememberPluginThemeHost(option);
      void updateSettings({
        theme: PLUGIN_THEME_PREFERENCE,
        pluginThemeId: option.id,
        pluginThemeSnapshot: snapshotPluginTheme(option),
      });
    },
    [updateSettings],
  );
  const value = useMemo(() => ({ options, selected, select }), [options, selected, select]);

  // The first settings load changes appearance keys. Mount screens only after applying it
  // so startup does not destroy and recreate an already-visible workspace.
  if (!hasAppliedAppearance || (!fontsLoaded && !fontLoadError)) return null;

  return (
    <ContributedThemesContext.Provider value={value}>
      <AppearanceSystemBars />
      {children}
    </ContributedThemesContext.Provider>
  );
}

export function useContributedThemes(): ContributedThemes {
  const themes = useContext(ContributedThemesContext);
  if (themes === null) throw new Error("useContributedThemes requires AppearanceProvider");
  return themes;
}
