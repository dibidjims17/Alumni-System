// src/navigation/AppNavigator.js
import React from 'react';
import { View, ActivityIndicator, StatusBar, Platform } from 'react-native';
import {
  NavigationContainer,
  StackActions,
  getStateFromPath,
  getPathFromState,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { Header, getHeaderTitle } from '@react-navigation/elements';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { House, Users, Briefcase, User, GraduationCap } from 'lucide-react-native';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../theme/ThemeContext';
import { TRIAL_MODE } from '../config';
import { navigationRef } from './navRef';
import { SafeAreaProvider, useSafeAreaInsets, useSafeAreaFrame } from 'react-native-safe-area-context';
import TrialBanner from '../components/TrialBanner';
import PilotTourPill from '../components/PilotTourPill';
import AppLogo from '../components/AppLogo';
import { useOpenNotificationOnTap } from '../notifications/openOnTap';

import LoginScreen from '../screens/LoginScreen';
import ChangePasswordScreen from '../screens/ChangePasswordScreen';
import YearCorrectionScreen from '../screens/YearCorrectionScreen';
import HomeScreen from '../screens/HomeScreen';
import NewsListScreen from '../screens/NewsListScreen';
import NewsDetailScreen from '../screens/NewsDetailScreen';
import SuggestPostScreen from '../screens/SuggestPostScreen';
import EventsListScreen from '../screens/EventsListScreen';
import EventDetailScreen from '../screens/EventDetailScreen';
import DirectoryScreen from '../screens/DirectoryScreen';

import ProfileScreen from '../screens/ProfileScreen';
import EditProfileScreen from '../screens/EditProfileScreen';
import ProfileSetupWizardScreen from '../screens/ProfileSetupWizardScreen';
import JobPreferencesScreen from '../screens/JobPreferencesScreen';
import EditSkillsScreen from '../screens/EditSkillsScreen';
import EditWorkExperienceScreen from '../screens/EditWorkExperienceScreen';
import EditEducationScreen from '../screens/EditEducationScreen';
import ResumeScreen from '../screens/ResumeScreen';
import DocumentsScreen from '../screens/DocumentsScreen';
import CareerProofScreen from '../screens/CareerProofScreen';
import TracerStudyScreen from '../screens/TracerStudyScreen';

import CareerHomeScreen from '../screens/CareerHomeScreen';
import JobsListScreen from '../screens/JobsListScreen';
import JobDetailScreen from '../screens/JobDetailScreen';
import MyApplicationsScreen from '../screens/MyApplicationsScreen';

import NotificationsScreen from '../screens/NotificationsScreen';

import ForgotPasswordScreen from '../screens/ForgotPasswordScreen';
import ResetPasswordScreen from '../screens/ResetPasswordScreen';

const Tab = createBottomTabNavigator();
const HomeStackNav = createNativeStackNavigator();
const CommunityStackNav = createNativeStackNavigator();
const CareerStackNav = createNativeStackNavigator();
const ProfileStackNav = createNativeStackNavigator();
const YearStackNav = createNativeStackNavigator();

// The conditional roots each render a different set of root routes, so a
// history entry that belongs to another root (e.g. /home after logout) can
// never be applied — React Navigation logs a RESET error and window.location
// ends up pointing at a screen the app isn't showing. Two module-level
// guards below keep them in sync; both are inert on native.
const ROOT_ROUTES = {
  auth: ['Login', 'ForgotPassword', 'ResetPassword'],
  changePassword: ['ChangePassword'],
  tracer: ['TracerStudy'],
  tabs: ['HomeTab', 'CommunityTab', 'CareerTab', 'ProfileTab', 'YearTab'],
};
// Which root is currently rendered — reassigned during render, before any
// listener can fire, so the guards always read the freshly committed root.
let activeRoot = 'auth';
// Last path the navigator synced its state to (recorded by the
// getPathFromState wrapper in LINKING below).
let currentPath = '';

const stateMatchesActiveRoot = (state) =>
  !state?.routes?.length ||
  state.routes.every((r) => ROOT_ROUTES[activeRoot].includes(r.name));

// Browser-history integration for the web build (React Navigation `linking`).
// Keeps window.location in sync with the navigator and lets browser
// back/forward walk in-app screens instead of exiting the SPA. Defined at
// module level so the object identity is stable across renders; the
// container reads it through a ref that updates every render anyway.
//
// `enabled` is web-only: on native this prop is inert, so app-side
// navigation (e.g. notification taps dispatching navigate()) is unchanged.
// The config covers every screen in every conditional root (auth stack,
// tracer/change-password gates, and the tabs) — routes missing from the
// currently active root are filtered on rehydrate or ignored on popstate,
// so a stale path can never crash the tree.
const LINKING = {
  enabled: Platform.OS === 'web',
  config: {
    screens: {
      // Auth stack (shown when logged out)
      Login: 'login',
      ForgotPassword: 'forgot-password',
      ResetPassword: 'reset-password',
      // Single-screen gate roots rendered instead of the tabs
      ChangePassword: 'change-password',
      TracerStudy: 'tracer-study',
      // Tabs — each tab's screens map to root-absolute paths (the tab
      // navigator itself contributes no path segment).
      //
      // initialRouteName makes getStateFromPath build every deep-linked
      // state as [tab root, target] instead of a root-less [target]. A
      // root-less stack (page refresh at /profile/resume, browser
      // forward) has nothing to pop: "back" bubbles out of the tab to
      // Home and the tab re-tap guard (nested.index > 0) never fires, so
      // the tab looked stuck on the detail screen. Runtime navigate()
      // already pushed onto the mounted root (lazy: false); this covers
      // the path-derived states. Only the focused leaf contributes to
      // the URL, so paths are unchanged.
      HomeTab: {
        initialRouteName: 'Home',
        screens: {
          Home: 'home',
          Notifications: 'notifications',
        },
      },
      CommunityTab: {
        initialRouteName: 'NewsList',
        screens: {
          NewsList: 'news',
          // Static path before the :param sibling — getStateFromPath sorts
          // static segments ahead of params, but keep the order explicit.
          SuggestPost: 'news/suggest',
          EventsList: 'events',
          EventDetail: 'events/:eventId',
          Directory: 'directory',
          NewsDetail: 'news/:newsId',
        },
      },
      CareerTab: {
        initialRouteName: 'CareerHome',
        screens: {
          CareerHome: 'career',
          CareerProof: 'career/proof',
          JobsList: 'career/jobs',
          MyApplications: 'career/applications',
          JobDetail: 'career/jobs/:jobId',
        },
      },
      ProfileTab: {
        initialRouteName: 'Profile',
        screens: {
          Profile: 'profile',
          EditProfile: 'profile/edit',
          ProfileWizard: 'profile/complete',
          JobPreferences: 'profile/job-preferences',
          EditSkills: 'profile/skills',
          EditWorkExperience: 'profile/work-experience',
          EditEducation: 'profile/education',
          Resume: 'profile/resume',
          Documents: 'profile/documents',
          TracerStudy: 'profile/tracer-study',
          YearCorrection: 'profile/year-correction',
          ChangePassword: 'profile/change-password',
        },
      },
      // Non-graduates swap Career/Profile for the Correction tab.
      YearTab: {
        initialRouteName: 'YearCorrection',
        screens: {
          YearCorrection: 'correction',
          ChangePassword: 'correction/change-password',
        },
      },
    },
  },
  // Deep links and history pops that resolve to another root's screens —
  // e.g. /home after logout, or /news while the tracer gate is up — return
  // undefined so the container falls back to the active root's initial
  // route instead of resetting to routes it doesn't render.
  getStateFromPath: (path, options) => {
    const state = getStateFromPath(path, options);
    return stateMatchesActiveRoot(state) ? state : undefined;
  },
  // Record the path the current state maps to so the popstate guard below
  // can rewrite stale entries to it.
  getPathFromState: (state, options) => {
    const path = getPathFromState(state, options);
    currentPath = path;
    return path;
  },
};

// popstate guard — registered at module load, i.e. BEFORE useLinking's own
// listener (which mounts with the container), so it runs first on every
// browser back/forward. When the entry belongs to a different root than the
// one on screen, rewrite it to the path the current state is synced to;
// useLinking then reads the corrected URL and resets to a state the active
// root can render (instead of a RESET error + a lying address bar).
if (Platform.OS === 'web' && typeof window !== 'undefined' && !window.__reunioPopstateGuard) {
  window.__reunioPopstateGuard = true;
  window.addEventListener('popstate', () => {
    if (!currentPath) return;
    const path = window.location.pathname + window.location.search;
    if (path === currentPath) return;
    let state;
    try {
      state = getStateFromPath(path, LINKING.config);
    } catch {
      return;
    }
    if (state && !stateMatchesActiveRoot(state)) {
      // Preserve React Navigation's {id} state so its in-memory index stays valid.
      window.history.replaceState(window.history.state, '', currentPath);
    }
  });
}

// Shared colors for the tab bar and stack headers.
const TAB_ICONS = {
  HomeTab: House,
  CommunityTab: Users,
  CareerTab: Briefcase,
  ProfileTab: User,
  YearTab: GraduationCap,
};

// CDM portal header: deep-green bar + 3px gold strip, white title.
// statusBarStyle 'light' fits every screen whose top is green; auth screens
// with a light top (Login/Forgot/Reset) override it per-screen below.
//
// The header is JS-rendered (`header:`) instead of the native one: on this
// setup react-native-screens reports a header height of 0 to native-stack,
// so the native header's in-flow spacer collapsed and every screen's content
// rendered *underneath* the opaque header — forms became unscrollable
// because their top fields were stuck behind it. A JS header lays out in
// flow and measures itself via onLayout, so content always starts below it.
// The gold strip moves into headerStyle (it used to come from
// headerBackground, which only exists to back a native header).
function headerOptions(c, statusBarStyle = 'light') {
  return {
    header: ({ back, options, route }) => (
      <Header
        {...options}
        back={back}
        title={getHeaderTitle(options, route.name)}
      />
    ),
    headerStyle: {
      backgroundColor: c.brandDeep,
      borderBottomWidth: 3,
      borderBottomColor: c.gold,
    },
    headerTintColor: '#FFFFFF',
    headerShadowVisible: false,
    headerTitleStyle: { fontWeight: '700', color: '#FFFFFF' },
    contentStyle: { backgroundColor: c.background },
    statusBarStyle,
    statusBarBackgroundColor: statusBarStyle === 'light' ? c.brandDeep : c.background,
  };
}

function HomeStack() {
  const { theme } = useTheme();
  return (
    <HomeStackNav.Navigator
      screenOptions={{ ...headerOptions(theme.colors), headerShown: false }}
    >
      <HomeStackNav.Screen name="Home" component={HomeScreen} />
      <HomeStackNav.Screen
        name="Notifications"
        component={NotificationsScreen}
        options={{ headerShown: true, title: 'Notifications' }}
      />
    </HomeStackNav.Navigator>
  );
}

function CommunityStack() {
  const { theme } = useTheme();
  return (
    <CommunityStackNav.Navigator
      screenOptions={{ ...headerOptions(theme.colors), headerShown: false }}
    >
      <CommunityStackNav.Screen
        name="NewsList"
        component={NewsListScreen}
        options={{ animation: 'none' }}
      />
      <CommunityStackNav.Screen
        name="SuggestPost"
        component={SuggestPostScreen}
        options={{ headerShown: false }}
      />
      <CommunityStackNav.Screen
        name="EventsList"
        component={EventsListScreen}
        options={{ animation: 'none' }}
      />
      <CommunityStackNav.Screen
        name="Directory"
        component={DirectoryScreen}
        options={{ animation: 'none' }}
      />
      <CommunityStackNav.Screen
        name="EventDetail"
        component={EventDetailScreen}
        options={{ headerShown: false }}
      />
      <CommunityStackNav.Screen
        name="NewsDetail"
        component={NewsDetailScreen}
        options={{ headerShown: false }}
      />
    </CommunityStackNav.Navigator>
  );
}

function CareerStack() {
  const { theme } = useTheme();
  return (
    <CareerStackNav.Navigator
      screenOptions={{ ...headerOptions(theme.colors), headerShown: false }}
    >
      <CareerStackNav.Screen
        name="CareerHome"
        component={CareerHomeScreen}
        options={{ animation: 'none' }}
      />
      <CareerStackNav.Screen name="CareerProof" component={CareerProofScreen} />
      <CareerStackNav.Screen
        name="JobsList"
        component={JobsListScreen}
        options={{ animation: 'none' }}
      />
      <CareerStackNav.Screen
        name="MyApplications"
        component={MyApplicationsScreen}
        options={{ animation: 'none' }}
      />
      <CareerStackNav.Screen
        name="JobDetail"
        component={JobDetailScreen}
        options={{ headerShown: false }}
      />
    </CareerStackNav.Navigator>
  );
}

function ProfileStack() {
  const { theme } = useTheme();
  return (
    <ProfileStackNav.Navigator screenOptions={headerOptions(theme.colors)}>
      <ProfileStackNav.Screen
        name="Profile"
        component={ProfileScreen}
        options={{ headerShown: false }}
      />
      <ProfileStackNav.Screen name="EditProfile" component={EditProfileScreen} options={{ title: 'Edit Profile' }} />
      <ProfileStackNav.Screen name="ProfileWizard" component={ProfileSetupWizardScreen} options={{ title: 'Complete Profile' }} />
      <ProfileStackNav.Screen name="JobPreferences" component={JobPreferencesScreen} options={{ title: 'Job Preferences' }} />
      <ProfileStackNav.Screen name="EditSkills" component={EditSkillsScreen} options={{ title: 'Edit Skills' }} />
      <ProfileStackNav.Screen name="EditWorkExperience" component={EditWorkExperienceScreen} options={{ title: 'Work Experience' }} />
      <ProfileStackNav.Screen name="EditEducation" component={EditEducationScreen} options={{ title: 'Education' }} />
      <ProfileStackNav.Screen name="Resume" component={ResumeScreen} options={{ headerShown: false }} />
      <ProfileStackNav.Screen name="Documents" component={DocumentsScreen} options={{ title: 'My Documents' }} />
      <ProfileStackNav.Screen
        name="TracerStudy"
        component={TracerStudyScreen}
        // The screen draws its own green progress header (Step N of 6 + dots
        // + Skip), filling the status-bar inset itself — exactly like the
        // pre-login gate. A stack header here would overlay it and hide the
        // step row behind the title.
        options={{ title: 'Graduate Tracer Study', headerShown: false }}
      />
      <ProfileStackNav.Screen name="YearCorrection" component={YearCorrectionScreen} options={{ headerShown: false }} />
      <ProfileStackNav.Screen
        name="ChangePassword"
        component={ChangePasswordScreen}
        options={({ route }) => ({
          title: 'Change Password',
          headerShown: !route.params?.inScreenBack,
        })}
      />
    </ProfileStackNav.Navigator>
  );
}

function YearStack() {
  const { theme } = useTheme();
  return (
    <YearStackNav.Navigator screenOptions={headerOptions(theme.colors)}>
      <YearStackNav.Screen
        name="YearCorrection"
        component={YearCorrectionScreen}
        options={{ headerShown: false }}
      />
      <YearStackNav.Screen
        name="ChangePassword"
        component={ChangePasswordScreen}
        options={{ headerShown: false }}
      />
    </YearStackNav.Navigator>
  );
}

function AppTabs() {
  const { theme } = useTheme();
  const { student } = useAuth();
  const c = theme.colors;
  // Career and Profile are graduate-only; non-graduates get a dedicated
  // Year Correction tab instead. (schoolYear refreshes on next login.)
  const isGraduate = student?.schoolYear === 'Graduate';
  return (
    <Tab.Navigator
      // Back always exits toward Home first (never walks tab history), and
      // each tab resets when left — returning to a tab always lands on its
      // root screen, never a stale pushed screen like Notifications.
      //
      // popToTopOnBlur is what actually implements that reset. A notification
      // tap pushes a detail screen onto the tab's stack (e.g. CareerProof or
      // NewsDetail), and without this the tab kept that stack, so every later
      // visit reopened the detail screen instead of the tab's home. NOTE:
      // `unmountOnBlur` used to be here, but it was removed in React
      // Navigation v7 and is silently ignored, so it never reset anything.
      backBehavior="initialRoute"
      // Re-tapping the tab you're already on jumps to that tab's root
      // screen — Material's rule ("tapping on the active action in the
      // bottom navigation bar will navigate the user to the top of the
      // view") and the iOS convention. BottomTabBar ignores a press on the
      // focused tab entirely (it only dispatches when `!focused`), and
      // @react-navigation/native-stack has its own tabPress listener that
      // fires the same popToTop one frame later — but against a stale
      // state closure once we've already reset, so it lands on an
      // already-rooted stack and logs a dev-only "POP_TO_TOP was not
      // handled" warning. This listener therefore both performs the reset
      // synchronously and calls preventDefault() so the library's
      // duplicate dispatch is skipped. It only acts when the pressed tab
      // is already focused: switching TO a tab must keep its stack so
      // notification deep links still land on their screen.
      screenListeners={({ navigation }) => ({
        tabPress: (e) => {
          if (!navigation.isFocused()) return;

          const tabState = navigation.getState();
          const current = tabState.routes[tabState.index];
          const nested = current?.state;

          // Same guards popToTopOnBlur uses in BottomTabView: only pop a
          // nested stack that actually has something above its root.
          if (
            nested?.type === 'stack' &&
            nested.key &&
            (nested.index ?? nested.routes.length - 1) > 0
          ) {
            // Skip native-stack's own tabPress→popToTop (next frame, stale
            // state) so only this dispatch runs.
            e?.preventDefault?.();
            navigation.dispatch({
              ...StackActions.popToTop(),
              target: nested.key,
            });
          }
        },
      })}
      screenOptions={({ route }) => ({
        headerShown: false,
        popToTopOnBlur: true,
        // Mount every tab's stack at startup. A deep link into a tab that
        // has never been visited (e.g. a news notification right after
        // login) would otherwise build that stack from the navigate params
        // alone — React Navigation's getStateFromParams produces a
        // root-less stack containing only the target screen — so "back"
        // immediately bubbled out to Home and the tab re-opened stuck on
        // the detail screen. With every stack already initialized, the
        // same navigate pushes the target onto the tab's real root instead
        // (back → tab root → Home). Root screens fetch in useFocusEffect,
        // so eager mounting costs no extra network requests.
        lazy: false,
        tabBarActiveTintColor: c.primary,
        tabBarInactiveTintColor: c.textMuted,
        tabBarLabelStyle: { fontSize: 11, fontWeight: '700' },
        tabBarItemStyle: { justifyContent: 'center', alignItems: 'center' },
        tabBarStyle: {
          backgroundColor: c.surface,
          // Signature gold edge frames the content, echoing the header strip.
          borderTopWidth: 2,
          borderTopColor: c.gold,
        },
        tabBarIcon: ({ color, size }) => {
          const Icon = TAB_ICONS[route.name];
          return Icon ? <Icon size={size} color={color} /> : null;
        },
      })}
    >
      <Tab.Screen name="HomeTab" component={HomeStack} options={{ tabBarLabel: 'Home' }} />
      <Tab.Screen name="CommunityTab" component={CommunityStack} options={{ tabBarLabel: 'Community' }} />
      {isGraduate ? (
        <>
          <Tab.Screen name="CareerTab" component={CareerStack} options={{ tabBarLabel: 'Career' }} />
          <Tab.Screen name="ProfileTab" component={ProfileStack} options={{ tabBarLabel: 'Profile' }} />
        </>
      ) : (
        <Tab.Screen name="YearTab" component={YearStack} options={{ tabBarLabel: 'Correction' }} />
      )}
    </Tab.Navigator>
  );
}

export default function AppNavigator() {
  const { student, isLoading } = useAuth();
  const { theme } = useTheme();
  const c = theme.colors;
  // Root safe-area values, used to seed the nested provider below the
  // trial banner without a first-frame flash (see the wrap in the return).
  const rootInsets = useSafeAreaInsets();
  const rootFrame = useSafeAreaFrame();

  // Tracer pre-screening gate (beta): graduates who haven't answered see the
  // questionnaire instead of the tabs. Skip/finish dismisses it for this
  // session only — the real submission flag lives on the server, so a fresh
  // login shows it again until the response is recorded.
  // Tapping a push notification opens the screen it is about; deferred
  // until the tab navigator is the active root (see openOnTap.js).
  useOpenNotificationOnTap(student, () => activeRoot === 'tabs');

  const [tracerDismissed, setTracerDismissed] = React.useState(false);
  const showTracerGate =
    !tracerDismissed &&
    !student?.mustChangePassword &&
    !student?.tracerCompleted &&
    student?.schoolYear === 'Graduate';

  // Keep the module-level root marker in sync with the root about to render
  // (read by the linking guards above; must be set before listeners can run).
  activeRoot = !student
    ? 'auth'
    : student.mustChangePassword
      ? 'changePassword'
      : showTracerGate
        ? 'tracer'
        : 'tabs';

  if (isLoading) {
    // Branded boot screen: matches the native splash (pale badge on
    // brandDeep) so startup reads as one continuous surface instead of
    // a bare spinner on green.
    return (
      <View
        style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: c.brandDeep }}
      >
        <StatusBar barStyle="light-content" backgroundColor={c.brandDeep} />
        <AppLogo size={148} variant="brand" />
        <ActivityIndicator size="small" color={c.gold} style={{ marginTop: 30 }} />
      </View>
    );
  }

  // Screens with a light top (their background shows behind the status bar)
  // need dark icons in light mode; dark mode's top is dark → light icons.
  const lightTopOptions = {
    ...headerOptions(c, theme.mode === 'dark' ? 'light' : 'dark'),
    headerShown: false,
    contentStyle: { backgroundColor: c.background },
    // Their tops show the themed background, not green — match it exactly.
    statusBarBackgroundColor: c.background,
  };
  const authOptions = {
    ...headerOptions(c),
    headerShown: false,
    contentStyle: { backgroundColor: c.background },
  };

  return (
    // Trial chrome (banner above, tour pill below) wraps the navigator —
    // NavigationContainer only renders context providers, so the wrapper
    // owns the layout and the navigators' flex:1 roots fill the rest.
    <View style={{ flex: 1 }}>
      {TRIAL_MODE ? <TrialBanner /> : null}
      {/* Nested safe-area provider placed BELOW the trial banner: insets
          are measured against the provider's own screen position, so
          while the banner occupies the status-bar strip everything inside
          sees a zero top inset — screens start flush under the banner
          instead of re-applying the status-bar padding a second time
          (the huge gap under the banner). With no banner above it, the
          provider sits at the window top and reports the normal inset.
          initialMetrics seeds top:0 for the trial build so the first
          frame is already correct (banner is always up on mount). */}
      <SafeAreaProvider
        initialMetrics={
          TRIAL_MODE
            ? { frame: rootFrame, insets: { ...rootInsets, top: 0 } }
            : undefined
        }
      >
      <NavigationContainer ref={navigationRef} linking={LINKING}>
      {!student ? (
        <HomeStackNav.Navigator screenOptions={authOptions}>
          <HomeStackNav.Screen name="Login" component={LoginScreen} options={lightTopOptions} />
          <HomeStackNav.Screen
            name="ForgotPassword"
            component={ForgotPasswordScreen}
            options={lightTopOptions}
          />
          <HomeStackNav.Screen
            name="ResetPassword"
            component={ResetPasswordScreen}
            options={lightTopOptions}
          />
        </HomeStackNav.Navigator>
      ) : student.mustChangePassword ? (
          <HomeStackNav.Navigator screenOptions={authOptions}>
            <HomeStackNav.Screen name="ChangePassword" component={ChangePasswordScreen} />
          </HomeStackNav.Navigator>
        ) : showTracerGate ? (
          <HomeStackNav.Navigator screenOptions={authOptions}>
            <HomeStackNav.Screen name="TracerStudy" options={{ headerShown: false }}>
              {(props) => <TracerStudyScreen {...props} onExit={() => setTracerDismissed(true)} />}
            </HomeStackNav.Screen>
          </HomeStackNav.Navigator>
        ) : (
          <AppTabs />
        )}
      </NavigationContainer>
      </SafeAreaProvider>
      {TRIAL_MODE ? <PilotTourPill /> : null}
    </View>
  );
}
