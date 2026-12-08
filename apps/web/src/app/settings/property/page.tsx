'use client';

import React, { useEffect, useState } from 'react';
import { BedDouble, Building2, Clock, CreditCard, FileText, Loader2, Star } from 'lucide-react';
import { SettingsShell, useSettingsPane } from '@/components/settings/settings-shell';
import { buttonStyles, panelStyles } from '@/components/ui/panel';
import { SegmentedTabs, SegmentedTabOption } from '@/components/ui/segmented-tabs';
import { Skeleton } from '@/components/ui/skeleton';
import {
  useActivePropertyQuery,
  usePropertyOnboarding,
  usePropertyStore,
  Step1Identity,
  Step2TimesTerms,
  Step3Rooms,
  Step4Amenities,
  Step5InvoiceTheme,
  Step6BankDetails,
} from '@/features/properties';

type PropertySection = 'identity' | 'times' | 'rooms' | 'amenities' | 'invoices' | 'bank';

/** Section, its tab, its save step and the description shown in the title bar. */
const SECTIONS: (SegmentedTabOption<PropertySection> & { step: 1 | 2 | 3 | 4 | 5 | 6; description: string; saveLabel: string })[] = [
  { value: 'identity', label: 'Identity', icon: Building2, step: 1, description: 'Name, logo, address and currency.', saveLabel: 'Save identity' },
  { value: 'times', label: 'Times and terms', icon: Clock, step: 2, description: 'Default check-in and check-out times, and the terms printed on invoices.', saveLabel: 'Save times and terms' },
  { value: 'rooms', label: 'Room types', icon: BedDouble, step: 3, description: 'Room categories, how many of each, and nightly rates.', saveLabel: 'Save room types' },
  { value: 'amenities', label: 'Amenities', icon: Star, step: 4, description: 'Free and paid extras guests can add to a stay.', saveLabel: 'Save amenities' },
  { value: 'invoices', label: 'Invoice design', icon: FileText, step: 5, description: 'The template used for every invoice from this property.', saveLabel: 'Save invoice design' },
  { value: 'bank', label: 'Bank details', icon: CreditCard, step: 6, description: 'Bank account, UPI handle and payment QR code shown on guest invoices.', saveLabel: 'Save bank details' },
];

export default function PropertySettingsPage() {
  useActivePropertyQuery();
  const activeProperty = usePropertyStore((s) => s.activeProperty);
  const { scrollPaneTop } = useSettingsPane();
  const [section, setSection] = useState<PropertySection>('identity');
  const {
    loading: loadingProperty,
    saving: savingProperty,
    step1Data,
    setStep1Data,
    step2Data,
    setStep2Data,
    roomTypes,
    setRoomTypes,
    amenities,
    setAmenities,
    selectedTemplateId,
    setSelectedTemplateId,
    bankData,
    setBankData,
    invoiceTemplates,
    loadPropertyData,
    saveStep,
  } = usePropertyOnboarding();

  useEffect(() => {
    if (activeProperty?.id) loadPropertyData(activeProperty.id);
  }, [activeProperty?.id, loadPropertyData]);

  const current = SECTIONS.find((s) => s.value === section) ?? SECTIONS[0];

  const changeSection = (next: PropertySection) => {
    setSection(next);
    scrollPaneTop();
  };

  return (
    <SettingsShell
      title="Property setup"
      description={current.description}
      module="properties"
      actions={
        <button
          type="button"
          onClick={() => saveStep(current.step)}
          disabled={savingProperty || loadingProperty}
          className={buttonStyles.primary}
        >
          {savingProperty && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
          {savingProperty ? 'Saving' : current.saveLabel}
        </button>
      }
      toolbar={<SegmentedTabs label="Property sections" options={SECTIONS} value={section} onChange={changeSection} />}
    >
      <div role="tabpanel" aria-label={current.label} className={`p-5 sm:p-6 ${panelStyles}`}>
        {loadingProperty ? (
          <div aria-busy="true" aria-label="Loading property settings" className="space-y-4">
            <Skeleton className="h-10 w-full rounded-full" />
            <Skeleton className="h-10 w-full rounded-full" />
            <Skeleton className="h-24 w-full rounded-2xl" />
          </div>
        ) : (
          <>
            {section === 'identity' && (
              <Step1Identity data={step1Data} onChange={setStep1Data} onSave={() => saveStep(1)} saving={savingProperty} isSettingsView />
            )}
            {section === 'times' && (
              <Step2TimesTerms data={step2Data} onChange={setStep2Data} onSave={() => saveStep(2)} saving={savingProperty} isSettingsView />
            )}
            {section === 'rooms' && (
              <Step3Rooms roomTypes={roomTypes} onChange={setRoomTypes} onSave={() => saveStep(3)} saving={savingProperty} isSettingsView />
            )}
            {section === 'amenities' && (
              <Step4Amenities amenities={amenities} onChange={setAmenities} onSave={() => saveStep(4)} saving={savingProperty} isSettingsView />
            )}
            {section === 'invoices' && (
              <Step5InvoiceTheme
                selectedTemplateId={selectedTemplateId}
                invoiceTemplates={invoiceTemplates}
                identityData={step1Data}
                bankData={bankData}
                roomTypes={roomTypes}
                onChange={setSelectedTemplateId}
                onSave={() => saveStep(5)}
                saving={savingProperty}
                isSettingsView
              />
            )}
            {section === 'bank' && (
              <Step6BankDetails data={bankData} onChange={setBankData} onSave={() => saveStep(6)} saving={savingProperty} isSettingsView />
            )}
          </>
        )}
      </div>
    </SettingsShell>
  );
}
