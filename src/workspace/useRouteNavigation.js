import { useEffect, useEffectEvent, useState } from 'react';
import { flushSync } from 'react-dom';
import { readRoute } from './preferences.js';
import { loadRouteView } from './routeViews.js';

export function useRouteNavigation(onNavigate, canLoadView) {
  const [navigation, setNavigation] = useState(() => ({
    route: readRoute(),
    View: null,
    loading: true,
    failed: false,
    motion: null,
  }));
  const resetWorkspace = useEffectEvent(onNavigate);
  const mayLoad = useEffectEvent(canLoadView);

  useEffect(() => {
    let version = 0;
    let activeTransition;

    async function showRoute(animate) {
      const request = ++version;
      const route = readRoute();
      activeTransition?.skipTransition();

      let View = null;
      let failed = false;
      try {
        if (mayLoad(route.page)) View = await loadRouteView(route.page);
      } catch {
        failed = true;
      }
      if (request !== version) return;

      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const visible = document.visibilityState === 'visible';
      const animateRoute = animate && !reduced && visible;
      const native = animateRoute && document.startViewTransition && window.scrollY < 12;
      const motion = native ? 'native' : animateRoute ? 'enter' : null;

      const update = () => {
        if (request !== version) return;
        flushSync(() => {
          if (animate) resetWorkspace();
          setNavigation({ route, View, loading: false, failed, motion });
        });
        if (animate) {
          window.scrollTo({ top: 0, behavior: 'instant' });
          document.getElementById('main-content')?.focus({ preventScroll: true });
        }
      };

      if (native) {
        const transition = document.startViewTransition(update);
        activeTransition = transition;
        transition.finished.then(
          () => {
            if (activeTransition === transition) activeTransition = undefined;
          },
          () => {
            if (activeTransition === transition) activeTransition = undefined;
          },
        );
      } else {
        // The initial read may run synchronously inside the mounting effect.
        await Promise.resolve();
        update();
      }
    }

    const onHashChange = () => {
      void showRoute(true);
    };
    window.addEventListener('hashchange', onHashChange);
    void showRoute(false);

    return () => {
      ++version;
      activeTransition?.skipTransition();
      window.removeEventListener('hashchange', onHashChange);
    };
  }, []);

  // A login can leave the hash on the same route while the account state changes.
  useEffect(() => {
    if (navigation.loading || navigation.View || navigation.failed) return;
    if (!canLoadView(navigation.route.page)) return;
    let cancelled = false;
    loadRouteView(navigation.route.page)?.then(
      (View) => {
        if (!cancelled)
          setNavigation((current) => (current !== navigation ? current : { ...current, View }));
      },
      () => {
        if (!cancelled)
          setNavigation((current) =>
            current !== navigation ? current : { ...current, failed: true },
          );
      },
    );
    return () => {
      cancelled = true;
    };
  }, [canLoadView, navigation]);

  return navigation;
}
