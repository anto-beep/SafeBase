# Cross-Platform Port Blueprint

## 1. Detection
- **source_platform**: Web (React)
- **target_platform**: Mobile (React Native / Expo)
- **Evidence**:
  - `/app/frontend` contains a massive, fully-developed React application with extensive routing (`react-router-dom` in `App.js`), dozens of complex pages (`src/pages`), and robust UI components (Shadcn/Tailwind).
  - `/app/mobile` contains only a bare-bones Expo scaffold (`app/index.tsx`, `_layout.tsx`, empty `utils` and `components` directories), indicating it is the target platform waiting to be built.

## 2. Existing App Map (Web)
The web application is an expansive WHS (Work Health and Safety) and Compliance platform.
- **Core Navigation & Routing**: Managed in `App.js` with public marketing pages, an authentication layer, and a protected `/dashboard` containing modules for both Admins/Managers and Workers.
- **Primary User Flows**:
  - **Auth**: Login, Registration, Password Reset, and Google OAuth.
  - **Mobile Worker Dashboard** (`src/pages/MobileWorker.jsx`): A focused view for on-site workers showing Check-in tools, expiring Licences, upcoming Toolbox Talks, recent SWMS (Safe Work Method Statements), and Training progress.
  - **Manager/Admin Dashboard**: Extensive CRUD operations for SWMS generation, Incident reporting and AI-assisted investigation, Risk Registers, Documents, Asset Management, and Worker Management.
- **Key Components**:
  - Component library built on Tailwind CSS (Shadcn-like structure).
  - Complex state flows managing capabilities, industry-specific data, and user roles.

## 3. Shared Backend API Surface
The backend (`/app/backend/server.py` and routers) exposes hundreds of endpoints. The mobile app will reuse these exact APIs without modification. Below are the critical APIs needed for the Mobile Worker MVP:

- **Authentication**:
  - `POST /api/auth/login` - Body: `{email, password}`. Returns auth token and user context.
  - `POST /api/auth/google-session` - Body: `{token}`. Verifies Google OAuth token.
  - `GET /api/auth/me` - Returns full `User` object (role, industries, permissions).
- **Worker & Check-ins**:
  - `GET /api/worker/my-summary` - Returns aggregated worker data (`licences_total`, `upcoming_toolbox`, `recent_swms`, `my_courses`).
  - `GET /api/worker/checkins` - Returns recent check-in history.
  - `POST /api/worker/checkin` - Body: `{site: string}`. Logs the worker's location.
- **Incidents**:
  - `GET /api/incidents` - Retrieves incidents associated with the worker/site.
  - `POST /api/incidents` - Submits a new incident report (supports AI processing).
- **SWMS (Safe Work Method Statements)**:
  - `GET /api/swms` - Lists available SWMS.
  - `GET /api/swms/{swms_id}` - Fetches SWMS details.
  - `POST /api/swms/{swms_id}/sign` - Logs a worker's acknowledgement/signature.
- **Documents & Licences**:
  - `GET /api/documents` - Fetches compliance documents.
  - `GET /api/licences` - Fetches worker credentials.

## 4. Data Models & Integrations
- **MongoDB Collections**: `users`, `workers`, `worker_checkins`, `incidents`, `swms`, `swms_sign_tokens`, `risks`, `compliance_docs`, `safety_toolbox_talks`, `academy_enrolments`.
- **Integrations**:
  - **Emergent LLM (AI)**: Used for generating Docs, SWMS, and Incident Root Cause Analysis (Backend).
  - **Resend**: Transactional emails (Backend).
  - **Stripe**: Billing and Subscription management (Primarily Web).
  - **Google OAuth**: *Platform Variant Required.* The web uses a web Client ID. The mobile app will require an Expo/iOS/Android specific Client ID to interface with Google Sign-in natively.

## 5. Port Requirements (Target Platform: Mobile)
The initial mobile application should focus on the **Worker-facing features**, porting the `MobileWorker.jsx` experience into a native tabbed application.

### App Structure (`expo-router`)
- **`app/_layout.tsx`**: Root layout providing Auth Context, React Query client, and Toast notifications.
- **`app/(auth)/login.tsx`**: Native login screen. Requires adaptation for mobile Google OAuth (`expo-auth-session` or similar).

### Core Tabs (`app/(tabs)`)
- **Dashboard (`app/(tabs)/index.tsx`)**:
  - The direct port of `MobileWorker.jsx`.
  - Must include the "Site Check-in" modal (using Native bottom sheets or modals).
  - Summary widgets for Licences, Toolbox Talks, SWMS, and Training.
- **SWMS (`app/(tabs)/swms.tsx`)**:
  - List view of assigned SWMS.
  - Detail view to read PDF/content and natively capture user signature.
- **Incidents (`app/(tabs)/incidents.tsx`)**:
  - Form to report hazards/incidents.
  - **Platform specific**: Requires `expo-image-picker` and Camera permissions to capture and upload evidence photos.
- **Profile / Settings (`app/(tabs)/profile.tsx`)**:
  - Basic worker profile, logout functionality, and offline sync status (if implemented).

### Platform Differences to Handle:
- **Environment Variables**: Use `EXPO_PUBLIC_BACKEND_URL` instead of `REACT_APP_BACKEND_URL`.
- **Styling**: Translate Tailwind classes using NativeWind, mapping to React Native `View` and `Text` components.
- **Interactions**: Replace Web `onClick` with `onPress`.
- **Navigation**: Replace React Router `useNavigate` with Expo Router `useRouter`.
- **UI Safety**: Wrap screens in `SafeAreaView` and use `KeyboardAvoidingView` for forms.

## 6. Open Questions / Risks
1. **Scope of V1**: Is the mobile app strictly limited to the "Mobile Worker" flow (Check-ins, SWMS, Incidents), or are Manager features (Risk registers, SWMS creation, Dashboard Analytics) required in the initial build? (Recommendation: Limit MVP to Worker features).
2. **Offline Support**: Do workers need to check-in or read SWMS when offline (e.g., remote sites without cell service)? If so, `AsyncStorage` or SQLite syncing will be required.
3. **Push Notifications**: The backend has `device-tokens` logic. Should we implement Expo Push Notifications in this MVP for alerts/reminders?
4. **Google Auth**: We need mobile-specific Google Client IDs configured in `app.json` and the backend to support native Google SSO.