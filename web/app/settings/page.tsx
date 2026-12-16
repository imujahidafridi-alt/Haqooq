"use client";

import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { PageShell } from '@/components/layout/PageShell';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { apiFetch } from '@/lib/api';
import { Settings, ShieldAlert, Check, RefreshCw, LayoutTemplate } from 'lucide-react';
import toast from 'react-hot-toast';

interface AppConfig {
  maintenanceMode: boolean;
  brandingTitle: string;
}

export default function SettingsPage() {
  const queryClient = useQueryClient();
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [brandingTitle, setBrandingTitle] = useState('');

  // Fetch settings config
  const { data: config, isLoading } = useQuery<AppConfig>({
    queryKey: ['app_config'],
    queryFn: async () => apiFetch('/api/settings')
  });

  // Sync server settings with local component state
  useEffect(() => {
    if (config) {
      setMaintenanceMode(config.maintenanceMode);
      setBrandingTitle(config.brandingTitle);
    }
  }, [config]);

  // Mutation to save settings
  const settingsMutation = useMutation({
    mutationFn: async (updated: AppConfig) => {
      return apiFetch('/api/settings', {
        method: 'POST',
        body: JSON.stringify(updated)
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['app_config'] });
      queryClient.invalidateQueries({ queryKey: ['audit_logs'] });
      toast.success('Settings saved');
    },
    onError: (err: any) => {
      toast.error(err.message || 'Could not save settings');
    }
  });

  const handleSave = () => {
    if (!brandingTitle.trim()) {
      toast.error('Enter an app name');
      return;
    }
    settingsMutation.mutate({
      maintenanceMode,
      brandingTitle: brandingTitle.trim()
    });
  };

  return (
    <PageShell title="App settings">
      <div className="max-w-4xl space-y-4">
        {isLoading ? (
          <div className="h-40 animate-pulse rounded-xl border border-slate-800 bg-slate-900" />
        ) : (
          <div className="space-y-4">
            <Card title="App settings">
              <p className="mb-4 text-sm text-slate-400">Manage the app name and maintenance message.</p>
              
              <div className="mb-4 grid gap-3 sm:grid-cols-2">
                {/* Maintenance Toggle */}
                <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/95 p-4">
                  <h4 className="text-sm font-semibold text-slate-400 flex items-center gap-1.5">
                    <ShieldAlert className="h-4 w-4 text-amber-500" />
                    Maintenance mode
                  </h4>
                  <p className="text-sm text-slate-200">
                    Displays a maintenance notice to users while this setting is active.
                  </p>
                  <div className="pt-2 flex items-center gap-3">
                    <Button
                      variant={maintenanceMode ? 'danger' : 'secondary'}
                      onClick={() => setMaintenanceMode((current) => !current)}
                    >
                      {maintenanceMode ? 'Turn off maintenance' : 'Turn on maintenance'}
                    </Button>
                    <span className="text-xs text-slate-500">Current setting: {maintenanceMode ? 'On' : 'Off'}</span>
                  </div>
                </div>

                {/* Branding Input */}
                <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/95 p-4">
                  <h4 className="text-sm font-semibold text-slate-400 flex items-center gap-1.5">
                    <LayoutTemplate className="h-4 w-4 text-brand-400" />
                    App name
                  </h4>
                  <div className="space-y-2">
                    <label className="block text-xs font-semibold text-slate-400">Name shown in the app</label>
                    <input
                      type="text"
                      value={brandingTitle}
                      onChange={(e) => setBrandingTitle(e.target.value)}
                      placeholder="Haqooq"
                      className="w-full bg-slate-900 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-brand-500"
                    />
                  </div>
                </div>
              </div>

              {/* Action Toolbar */}
              <div className="flex justify-end gap-2 border-t border-slate-800 pt-4">
                <Button
                  variant="outline"
                  onClick={() => {
                    if (config) {
                      setMaintenanceMode(config.maintenanceMode);
                      setBrandingTitle(config.brandingTitle);
                      toast.success('Changes reset');
                    }
                  }}
                  disabled={settingsMutation.isPending}
                  className="flex items-center gap-1.5"
                >
                  <RefreshCw className="h-4 w-4" />
                  Reset
                </Button>
                <Button
                  variant="primary"
                  onClick={handleSave}
                  isLoading={settingsMutation.isPending}
                  className="flex items-center gap-1.5"
                >
                  <Check className="h-4 w-4" />
                  Save changes
                </Button>
              </div>
            </Card>

          </div>
        )}
      </div>
    </PageShell>
  );
}

