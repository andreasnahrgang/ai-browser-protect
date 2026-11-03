<script lang="ts">
  import { createAppModels, tabs } from './popup-model';
  import DetectTab from './components/DetectTab.svelte';
  import AppHeader from '../ui/shared/components/AppHeader.svelte';
  import LoadErrorAlert from '../ui/shared/components/LoadErrorAlert.svelte';
  import ProtectTab from './components/ProtectTab.svelte';
  import SettingsTab from './components/SettingsTab.svelte';
  import SelfTestTab from './components/SelfTestTab.svelte';
  import Toggle from '../ui/shared/components/Toggle.svelte';

  const { navigation, protection, categories, vault, selfTest, settings, loadError, saveError } =
    createAppModels();
  const { activeTab, setActiveTab } = navigation;
  const { enabled: protectionEnabled, version, modelLabel } = protection;
</script>

<div class="page-frame">
  <main class="popup-shell" aria-label="Privacy Guardrail popup">
    <header class="shell-header">
      <div class="brand-bar">
        <AppHeader subtitle={`v${$version} · ${$modelLabel}`}>
          <Toggle
            checked={$protectionEnabled}
            label="Master protection"
            onchange={(checked) => protection.setEnabled(checked)}
          />
        </AppHeader>
      </div>

      <nav class="tab-nav" aria-label="Popup sections">
        {#each tabs as tab (tab.id)}
          <button
            type="button"
            class:active={$activeTab === tab.id}
            aria-current={$activeTab === tab.id ? 'page' : undefined}
            onclick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        {/each}
      </nav>
    </header>

    <section class="shell-body" aria-live="polite">
      <LoadErrorAlert loadError={$loadError} saveError={$saveError} />
      {#if $activeTab === 'protect'}
        <ProtectTab
          {protection}
          {categories}
          {vault}
          openPrivacyPolicy={settings.openPrivacyPolicy}
          openTermsOfUse={settings.openTermsOfUse}
          openImpressum={settings.openImpressum}
        />
      {:else if $activeTab === 'detect'}
        <DetectTab {categories} />
      {:else if $activeTab === 'test'}
        <SelfTestTab
          testSample={selfTest.testSample}
          isRunning={selfTest.isRunning}
          selfTestResult={selfTest.selfTestResult}
          enabledCount={categories.enabledCount}
          feedbackCounts={selfTest.feedbackCounts}
          runSelfTest={selfTest.runSelfTest}
        />
      {:else if $activeTab === 'settings'}
        <SettingsTab
          sensitivity={settings.sensitivity}
          debug={settings.debug}
          clipboardInterceptEnabled={settings.clipboardInterceptEnabled}
          nerModel={settings.nerModel}
          nerModelChoice={settings.nerModelChoice}
          nerModelChoices={settings.nerModelChoices}
          sensitivityMode={categories.sensitivityMode}
          feedbackCounts={selfTest.feedbackCounts}
          savedIdentityCount={vault.savedIdentityCount}
          setGlobalSensitivity={settings.setGlobalSensitivity}
          setDebug={settings.setDebug}
          setClipboardInterceptEnabled={settings.setClipboardInterceptEnabled}
          setNerModelChoice={settings.setNerModelChoice}
          openOptions={settings.openOptions}
          openIssueReport={settings.openIssueReport}
          openSecurityReport={settings.openSecurityReport}
          openPrivacySupport={settings.openPrivacySupport}
          openPrivacyPolicy={settings.openPrivacyPolicy}
          openTermsOfUse={settings.openTermsOfUse}
          openImpressum={settings.openImpressum}
          clearFeedback={selfTest.clearFeedback}
          clearConversationRecords={vault.clearConversationRecords}
        />
      {/if}
    </section>

    <footer class="shell-footer">
      <button type="button" onclick={() => settings.openOptions()}>More settings…</button>
    </footer>
  </main>
</div>

<style>
  :global(html),
  :global(body),
  :global(#app) {
    margin: 0;
    width: var(--popup-width);
    min-height: var(--popup-height);
  }
  :global(body) {
    font-family: var(--font-sans);
    background: var(--color-surface-canvas);
    color: var(--color-ink);
  }

  /* Card shell shared by every popup card component. */
  :global(.pg-card) {
    overflow: hidden;
    border: var(--border-hairline);
    border-radius: var(--radius-lg);
    background: var(--color-card);
  }

  .page-frame {
    min-height: var(--popup-height);
    display: grid;
    place-items: center;
    box-sizing: border-box;
  }
  .popup-shell {
    width: var(--popup-width);
    height: var(--popup-height);
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background: var(--color-surface);
    color: var(--color-ink);
  }
  .shell-header {
    flex-shrink: 0;
    background: var(--color-header);
    color: white;
    border-bottom: 1px solid rgb(255 255 255 / 6%);
  }
  .brand-bar {
    padding: 12px 18px;
  }
  .tab-nav {
    display: flex;
    position: relative;
    border-top: 1px solid rgb(255 255 255 / 6%);
  }
  .tab-nav button {
    position: relative;
    flex: 1;
    padding: 11px 8px 12px;
    border: 0;
    border-bottom: 2px solid transparent;
    margin-bottom: -1px;
    background: transparent;
    color: rgb(255 255 255 / 50%);
    font-size: 12px;
    font-weight: 500;
    letter-spacing: 0.1px;
    cursor: pointer;
  }
  .tab-nav button.active {
    border-bottom-color: var(--color-glow);
    box-shadow: inset 0 -14px 28px -11px var(--color-glow);
    color: white;
    font-weight: 600;
  }
  .shell-body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 12px 12px 16px;
    background: var(--color-surface);
  }
  .shell-footer {
    flex-shrink: 0;
    padding: 8px 12px;
    border-top: 1px solid rgb(14 23 38 / 8%);
    background: var(--color-header);
  }
  .shell-footer button {
    width: 100%;
    padding: 6px;
    border: 0;
    background: transparent;
    color: var(--color-focus);
    font-size: 12px;
    font-weight: 500;
    cursor: pointer;
  }
</style>
