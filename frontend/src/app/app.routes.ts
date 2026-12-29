import { Routes } from '@angular/router';

import { signedIn } from './core/identity';

export const routes: Routes = [
  ...['login', 'register', 'forgot', 'resend', 'reset', 'verify'].map((path) => ({
    path,
    loadComponent: () => import('./features/auth').then((m) => m.Auth),
  })),
  {
    path: '',
    canActivate: [signedIn],
    loadComponent: () => import('./layout/shell').then((m) => m.Shell),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      {
        path: 'dashboard',
        title: 'Today · NOVA',
        loadComponent: () => import('./features/dashboard').then((m) => m.Dashboard),
      },
      {
        path: 'tasks',
        title: 'Tasks · NOVA',
        loadComponent: () => import('./features/tasks').then((m) => m.Tasks),
      },
      {
        path: 'projects',
        title: 'Projects · NOVA',
        loadComponent: () => import('./features/projects').then((m) => m.Projects),
      },
      {
        path: 'calendar',
        title: 'Calendar · NOVA',
        loadComponent: () => import('./features/calendar').then((m) => m.Calendar),
      },
      {
        path: 'knowledge',
        title: 'Knowledge · NOVA',
        loadComponent: () => import('./features/knowledge').then((m) => m.Knowledge),
      },
      {
        path: 'goals',
        title: 'Goals · NOVA',
        loadComponent: () => import('./features/goals').then((m) => m.Goals),
      },
      {
        path: 'habits',
        title: 'Habits · NOVA',
        loadComponent: () => import('./features/habits').then((m) => m.Habits),
      },
      {
        path: 'focus',
        title: 'Focus · NOVA',
        loadComponent: () => import('./features/focus').then((m) => m.Focus),
      },
      {
        path: 'analytics',
        title: 'Analytics · NOVA',
        loadComponent: () => import('./features/analytics').then((m) => m.Analytics),
      },
      {
        path: 'assistant',
        title: 'Assistant · NOVA',
        loadComponent: () => import('./features/assistant').then((m) => m.Assistant),
      },
      {
        path: 'automations',
        title: 'Automations · NOVA',
        loadComponent: () => import('./features/automations').then((m) => m.Automations),
      },
      {
        path: 'notifications',
        title: 'Notifications · NOVA',
        loadComponent: () => import('./features/notifications').then((m) => m.Notifications),
      },
      {
        path: 'settings',
        title: 'Settings · NOVA',
        loadComponent: () => import('./features/settings').then((m) => m.Settings),
      },
      { path: '**', redirectTo: 'dashboard' },
    ],
  },
];
