'use client';

import { quakeLine } from '@/lib/quake-place';
import { useState, useEffect, useCallback } from 'react';
import { formatDistanceToNow } from 'date-fns';
import Link from 'next/link';
import type { Earthquake } from '@/lib/types';
import { getMagnitudeColor } from '@/lib/analysis';
import { useUnits } from '@/lib/unit-context';
import { formatDistance } from '@/lib/units';
import { getLocationContext } from '@/lib/regions';
import { FeltReportForm } from '@/components/community/felt-report-form';
import {
  X,
  Zap,
  MapPin,
  ChevronRight,
  CheckCircle2,
  ArrowLeft,
  Sparkles,
  MessageCircle,
} from 'lucide-react';

interface QuickReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  earthquakes: Earthquake[];
  userLocation?: { lat: number; lon: number } | null;
}

type ModalStep = 'select' | 'report' | 'success';

export function QuickReportModal({ 
  isOpen, 
  onClose, 
  earthquakes,
  userLocation,
}: QuickReportModalProps) {
  const { unitSystem } = useUnits();
  const [step, setStep] = useState<ModalStep>('select');
  const [selectedQuake, setSelectedQuake] = useState<Earthquake | null>(null);

  // Filter to recent earthquakes (last 12 hours) - show more during swarms
  const recentQuakes = earthquakes
    .filter(eq => Date.now() - eq.timestamp < 12 * 60 * 60 * 1000)
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, 20);

  // Calculate distance helper (returns km)
  const getDistanceKm = useCallback((eq: Earthquake) => {
    if (!userLocation) return null;
    const R = 6371; // Earth radius in km
    const dLat = (eq.latitude - userLocation.lat) * Math.PI / 180;
    const dLon = (eq.longitude - userLocation.lon) * Math.PI / 180;
    const a = 
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(userLocation.lat * Math.PI / 180) * Math.cos(eq.latitude * Math.PI / 180) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }, [userLocation]);

  // Reset state when modal closes
  useEffect(() => {
    if (!isOpen) {
      setTimeout(() => {
        setStep('select');
        setSelectedQuake(null);
      }, 300);
    }
  }, [isOpen]);

  // Handle quake selection
  const handleSelectQuake = (eq: Earthquake) => {
    setSelectedQuake(eq);
    setStep('report');
  };

  const handleBack = () => {
    setStep('select');
    setSelectedQuake(null);
  };

  if (!isOpen) return null;

  return (
    <>
      {/* Backdrop */}
      <div 
        className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 transition-opacity duration-300"
        onClick={onClose}
      />

      {/* Modal - positioned above bottom nav on mobile */}
      <div 
        className="fixed bottom-16 left-0 right-0 z-50 md:bottom-auto md:top-1/2 md:left-1/2 md:-translate-x-1/2 md:-translate-y-1/2 md:max-w-lg md:w-full"
      >
        <div className="bg-[#111111] border-t border-white/10 md:border rounded-t-2xl md:rounded-2xl shadow-2xl max-h-[70vh] md:max-h-[85vh] overflow-hidden animate-in slide-in-from-bottom duration-300 md:slide-in-from-bottom-0 md:fade-in">
          
          {/* Header */}
          <div className="sticky top-0 bg-[#111111]/95 backdrop-blur-xl border-b border-white/5 p-4 flex items-center justify-between z-10">
            <div className="flex items-center gap-3">
              {step === 'report' && (
                <button
                  onClick={handleBack}
                  className="p-2 -ml-2 rounded-lg hover:bg-white/10 transition-colors"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
              )}
              <div className="flex items-center gap-2">
                <div className="p-2 bg-gradient-to-br from-amber-500/20 to-orange-500/20 rounded-lg border border-amber-500/30">
                  <Zap className="w-4 h-4 text-amber-400" />
                </div>
                <div>
                  <h2 className="font-semibold text-white">
                    {step === 'select' && 'Did You Feel It?'}
                    {step === 'report' && 'What Did You Feel?'}
                    {step === 'success' && 'Report Submitted!'}
                  </h2>
                  <p className="text-xs text-neutral-500">
                    {step === 'select' && 'Select the earthquake you felt'}
                    {step === 'report' && selectedQuake && `M${(selectedQuake.magnitude ?? 0).toFixed(1)}, ${quakeLine(selectedQuake, unitSystem)}`}
                    {step === 'success' && 'Thanks for contributing!'}
                  </p>
                </div>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-2 rounded-lg hover:bg-white/10 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Content */}
          <div className="overflow-y-auto max-h-[calc(70vh-80px)] md:max-h-[calc(85vh-80px)]">
            
            {/* Step 1: Select Earthquake */}
            {step === 'select' && (
              <div className="p-4 space-y-2">
                {recentQuakes.length === 0 ? (
                  <div className="text-center py-12">
                    <Sparkles className="w-12 h-12 text-neutral-600 mx-auto mb-4" />
                    <p className="text-neutral-400">No recent earthquakes in the last 12 hours</p>
                    <p className="text-sm text-neutral-500 mt-2">Check back later!</p>
                  </div>
                ) : (
                  <>
                    <p className="text-sm text-neutral-400 mb-3">
                      Recent earthquakes in the Bay Area:
                    </p>
                    {recentQuakes.map(eq => {
                      const distanceKm = getDistanceKm(eq);
                      return (
                        <button
                          key={eq.id}
                          onClick={() => handleSelectQuake(eq)}
                          className="w-full flex items-center gap-3 p-3 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/5 hover:border-white/10 transition-all group text-left"
                        >
                          <div 
                            className="w-12 h-12 rounded-xl flex items-center justify-center font-bold text-base flex-shrink-0"
                            style={{ 
                              backgroundColor: getMagnitudeColor(eq.magnitude) + '20',
                              color: getMagnitudeColor(eq.magnitude),
                              border: `1px solid ${getMagnitudeColor(eq.magnitude)}40`
                            }}
                          >
                            {(eq.magnitude ?? 0).toFixed(1)}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="font-medium text-white truncate">
                              {quakeLine(eq, unitSystem)}
                            </div>
                            <div className="flex items-center gap-3 text-xs text-neutral-500 mt-1">
                              <span suppressHydrationWarning>{(() => {
                                try {
                                  return formatDistanceToNow(eq.time, { addSuffix: true });
                                } catch {
                                  return 'recently';
                                }
                              })()} · {new Date(eq.time).toLocaleString('en-US', { timeZone: 'America/Los_Angeles', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true })} PST</span>
                              {distanceKm !== null && (
                                <>
                                  <span>•</span>
                                  <span className="flex items-center gap-1">
                                    <MapPin className="w-3 h-3" />
                                    {formatDistance(distanceKm, unitSystem, 0)} away
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                          <ChevronRight className="w-5 h-5 text-neutral-600 group-hover:text-white transition-colors flex-shrink-0" />
                        </button>
                      );
                    })}
                  </>
                )}
              </div>
            )}

            {/* Step 2: Report */}
            {step === 'report' && selectedQuake && (
              <div className="p-4">
                <FeltReportForm earthquakeId={selectedQuake.id} source="quick_report" onSubmitted={() => setStep('success')} />
              </div>
            )}

            {/* Step 3: Success */}
            {step === 'success' && selectedQuake && (
              <div className="p-6 text-center">
                <div className="w-20 h-20 mx-auto mb-6 rounded-full bg-gradient-to-br from-green-500/20 to-emerald-500/20 border border-green-500/30 flex items-center justify-center animate-in zoom-in duration-300">
                  <CheckCircle2 className="w-10 h-10 text-green-500" />
                </div>
                <h3 className="text-xl font-bold text-white mb-2">Thank You!</h3>
                <p className="text-neutral-400 mb-6">
                  Your report shows neighbors how far the shaking reached.
                </p>

                {/* Actions */}
                <div className="space-y-3">
                  <Link prefetch={false}
                    href={`/community?quake=${selectedQuake.id}`}
                    onClick={onClose}
                    className="flex items-center justify-center gap-2 w-full py-3 bg-white/10 hover:bg-white/15 border border-white/10 rounded-xl text-white font-medium transition-colors"
                  >
                    <MessageCircle className="w-5 h-5" />
                    See what others felt
                  </Link>
                  <button
                    onClick={onClose}
                    className="w-full py-3 text-neutral-400 hover:text-white transition-colors"
                  >
                    Close
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

