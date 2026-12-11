import React, { useState } from 'react';
import { Calendar, ChevronDown, ChevronUp, KeyRound, Luggage } from 'lucide-react';
import { SimulationInputs, TrialRollup } from '../engine/types';
import { formatCurrency } from './Charts';

interface FollowOneNightProps {
  inputs: SimulationInputs;
  availableCaps: number[];
  selectedCap: number;
  selectedTrialIndex: number;
  selectedNightIndex: number;
  trialRollup: TrialRollup | null;
  onSelectCap: (cap: number) => void;
  onSelectTrial: (trialIndex: number) => void;
  onSelectNight: (nightIndex: number) => void;
}

export const FollowOneNight: React.FC<FollowOneNightProps> = ({
  inputs,
  availableCaps,
  selectedCap,
  selectedTrialIndex,
  selectedNightIndex,
  trialRollup,
  onSelectCap,
  onSelectTrial,
  onSelectNight,
}) => {
  const [showTechDetails, setShowTechDetails] = useState(false);
  const [showFullPeriod, setShowFullPeriod] = useState(true);

  if (!trialRollup || trialRollup.nights.length === 0) {
    return (
      <div className="bg-white border border-[#DFD7C8] rounded-lg p-6 text-sm text-[#5B4336]">
        Loading trial detail…
      </div>
    );
  }

  const night =
    trialRollup.nights[Math.min(selectedNightIndex, trialRollup.nights.length - 1)] ??
    trialRollup.nights[0];

  const steps = [
    {
      step: 'a. Booking Requests (Normal)',
      value: `${night.demand} requests`,
      detail: `${night.weekday} (${
        night.isWeekend ? 'Weekend' : 'Weekday'
      }) mean ${night.effectiveDemandMean.toFixed(1)}, σ = ${inputs.demandStdDev}`,
      distribution: 'Normal distribution',
      distNote:
        'Models continuous booking volume around the weekday or weekend average, rounded to whole rooms and floored at zero.',
      tech: `NORM.INV(u=${night.demandU.toFixed(6)}, μ=${night.effectiveDemandMean.toFixed(
        2
      )}, σ=${inputs.demandStdDev}) = ${night.rawDemand.toFixed(2)} → ${night.demand}`,
    },
    {
      step: 'b. Accepted vs. Unmet Demand',
      value: `${night.acceptedBookings} accepted`,
      detail: `Booking cap ${selectedCap} leaves ${night.unmetDemand} unmet request(s)`,
      distribution: 'Capacity cap',
      distNote:
        'Reservations accepted are the smaller of total demand and the selected nightly booking cap.',
      tech: `MIN(${night.demand}, ${selectedCap}) = ${night.acceptedBookings}; Unmet = ${night.demand} − ${night.acceptedBookings} = ${night.unmetDemand}`,
    },
    {
      step: 'c. Advance Cancellations (Binomial)',
      value: `−${night.cancellations} canceled`,
      detail: `${(inputs.cancellationRate * 100).toFixed(1)}% cancel rate on ${
        night.acceptedBookings
      } accepted bookings`,
      distribution: 'Binomial distribution',
      distNote:
        'Each accepted reservation independently cancels with fixed probability p, modeled via the inverse binomial draw.',
      tech: `CRITBINOM(${night.acceptedBookings}, ${inputs.cancellationRate}, u=${night.cancelU.toFixed(
        6
      )}) = ${night.cancellations}`,
    },
    {
      step: 'd. Eligible Resales (Binomial)',
      value: `+${night.resales} resold`,
      detail: `${(inputs.resaleProbability * 100).toFixed(1)}% resale rate on pool of ${
        night.eligibleResalePool
      } (min of canceled & unmet)`,
      distribution: 'Binomial distribution',
      distNote:
        'Canceled rooms can only be resold up to the unmet demand waiting for a room; each eligible slot resells independently.',
      tech: `Pool = MIN(${night.cancellations}, ${night.unmetDemand}) = ${night.eligibleResalePool}; CRITBINOM(${night.eligibleResalePool}, ${inputs.resaleProbability}, u=${night.resaleU.toFixed(
        6
      )}) = ${night.resales}`,
    },
    {
      step: 'e. Confirmed & Same-Day No-Shows (Binomial)',
      value: `${night.confirmedBookings} confirmed · −${night.noShows} no-shows`,
      detail: `${(night.effectiveNoShowRate * 100).toFixed(1)}% no-show rate${
        night.disruptionActiveTonight ? ' (disruption rate active)' : ''
      }`,
      distribution: night.disruptionActiveTonight
        ? 'Bernoulli + Binomial'
        : 'Binomial distribution',
      distNote: night.disruptionActiveTonight
        ? 'A single Bernoulli trial triggers the period disruption event; affected nights switch to the disruption no-show rate.'
        : 'Every confirmed reservation independently fails to arrive on check-in day with the no-show probability.',
      tech: `Confirmed = ${night.acceptedBookings} − ${night.cancellations} + ${
        night.resales
      } = ${night.confirmedBookings}; CRITBINOM(${night.confirmedBookings}, ${
        night.effectiveNoShowRate
      }, u=${night.noShowU.toFixed(6)}) = ${night.noShows}`,
    },
    {
      step: 'f. Arrivals, Occupied Rooms & Walks',
      value: `${night.arrivals} arrivals → ${night.occupiedRooms} occupied · ${night.walks} walks`,
      detail:
        night.walks > 0
          ? `${night.walks} guest parties moved to another hotel (walks)`
          : `All arriving guests fit within ${inputs.physicalRooms} physical rooms`,
      distribution: 'Physical limit',
      distNote:
        'Walks occur when arriving guests exceed physical capacity; each walked party is relocated to a partner hotel.',
      tech: `Arrivals = ${night.confirmedBookings} − ${night.noShows} = ${night.arrivals}; Occupied = MIN(${night.arrivals}, ${inputs.physicalRooms}) = ${night.occupiedRooms}; Walks = MAX(0, ${night.arrivals} − ${inputs.physicalRooms}) = ${night.walks}`,
    },
    {
      step: 'g–h. Net Room Revenue & Breach Flag',
      value: `${formatCurrency(night.netRevenue)} · ${
        night.isBreach
          ? `Breach (>${inputs.walkThreshold} walks)`
          : `Within limit (≤${inputs.walkThreshold} walks)`
      }`,
      detail: `${night.occupiedRooms} rooms × $${(
        inputs.roomPrice - inputs.housekeepingCost
      ).toFixed(2)} margin − ${night.walks} walks × $${night.effectiveWalkCost.toFixed(2)}`,
      distribution: 'Nightly P&L',
      distNote: night.disruptionActiveTonight
        ? 'Disruption partner-room multiplier applies to partner hotel cost tonight while transport stays fixed.'
        : 'Occupied room margin minus total relocation costs for any walked guests.',
      tech: `${night.occupiedRooms} × (${inputs.roomPrice} − ${inputs.housekeepingCost}) − ${
        night.walks
      } × (${night.effectivePartnerCost.toFixed(2)} + ${inputs.transportCompensation}) = ${night.netRevenue.toFixed(
        2
      )}`,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Selector Bar */}
      <div className="bg-white border border-[#DFD7C8] rounded-lg p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#163628]">
              Follow One Night &amp; Period Roll-Up
            </h2>
            <p className="text-xs text-[#735B4E]">
              Inspect the exact path of booking requests, cancellations, resales, arrivals, and walks
              for any simulated trial and night.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowTechDetails((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#D7CCB8] bg-[#FAF7F2] text-[#2E1E17] hover:border-[#163628]"
          >
            {showTechDetails ? 'Hide' : 'Show'} workbook formulas &amp; draws
            {showTechDetails ? (
              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="space-y-1">
            <label htmlFor="inspect-trial" className="text-xs font-medium text-[#2E1E17]">
              Simulated Trial (1 to {inputs.trials})
            </label>
            <input
              id="inspect-trial"
              type="number"
              min={1}
              max={inputs.trials}
              value={selectedTrialIndex + 1}
              onChange={(e) => {
                const v = parseInt(e.target.value, 10);
                if (Number.isInteger(v) && v >= 1 && v <= inputs.trials) {
                  onSelectTrial(v - 1);
                }
              }}
              className="w-full rounded-md border border-[#D7CCB8] bg-[#FAF7F2] px-3 py-1.5 text-sm font-mono tabular-nums text-[#2E1E17]"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="inspect-night" className="text-xs font-medium text-[#2E1E17]">
              Night in Period (1 to {inputs.analysisDays})
            </label>
            <input
              id="inspect-night"
              type="number"
              min={1}
              max={inputs.analysisDays}
              value={selectedNightIndex + 1}
              onChange={(e) => {
                const v = parseInt(e.target.value, 10);
                if (Number.isInteger(v) && v >= 1 && v <= inputs.analysisDays) {
                  onSelectNight(v - 1);
                }
              }}
              className="w-full rounded-md border border-[#D7CCB8] bg-[#FAF7F2] px-3 py-1.5 text-sm font-mono tabular-nums text-[#2E1E17]"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="inspect-cap" className="text-xs font-medium text-[#2E1E17]">
              Booking Cap Policy
            </label>
            <select
              id="inspect-cap"
              value={selectedCap}
              onChange={(e) => onSelectCap(Number(e.target.value))}
              className="w-full rounded-md border border-[#D7CCB8] bg-[#FAF7F2] px-3 py-1.5 text-sm font-mono tabular-nums text-[#2E1E17]"
            >
              {availableCaps.map((cap) => (
                <option key={cap} value={cap}>
                  Cap {cap} {cap === inputs.physicalRooms ? '(Status quo)' : ''}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Period Quick Summary */}
        <div className="pt-3 border-t border-[#EAE3D5] flex flex-wrap items-center gap-4 text-xs text-[#5B4336] tabular-nums">
          <span className="inline-flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-[#997437]" aria-hidden="true" />
            Trial #{trialRollup.trialNumber} Total Revenue:{' '}
            <strong className="text-[#2E1E17] font-mono">
              {formatCurrency(trialRollup.totalRevenue)}
            </strong>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Luggage className="w-3.5 h-3.5 text-[#997437]" aria-hidden="true" />
            Total Walks: <strong className="text-[#2E1E17] font-mono">{trialRollup.totalWalks}</strong>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <KeyRound className="w-3.5 h-3.5 text-[#997437]" aria-hidden="true" />
            Period Status:{' '}
            <strong className={trialRollup.hasBreach ? 'text-[#B91C1C]' : 'text-[#163628]'}>
              {trialRollup.hasBreach
                ? `Breach (${trialRollup.breachNights} breach night${
                    trialRollup.breachNights > 1 ? 's' : ''
                  })`
                : 'No breach nights'}
            </strong>
          </span>
          {inputs.disruptionEnabled && (
            <span>
              Disruption event (Bernoulli):{' '}
              <strong className="text-[#2E1E17]">
                {trialRollup.disruptionTriggered
                  ? `Triggered (nights ${inputs.disruptionStartNight}–${inputs.disruptionEndNight})`
                  : 'Did not trigger'}
              </strong>
            </span>
          )}
        </div>
      </div>

      {/* Step-by-step Night Breakdown */}
      <div className="bg-white border border-[#DFD7C8] rounded-lg divide-y divide-[#EAE3D5]">
        {steps.map((item) => (
          <div
            key={item.step}
            className="p-4 sm:px-5 grid grid-cols-1 lg:grid-cols-12 gap-3 items-start"
          >
            <div className="lg:col-span-5 space-y-0.5">
              <p className="text-xs font-semibold text-[#163628]">{item.step}</p>
              <p className="font-mono text-base font-semibold text-[#2E1E17] tabular-nums">
                {item.value}
              </p>
              <p className="text-xs text-[#5B4336] tabular-nums">{item.detail}</p>
            </div>
            <div className="lg:col-span-7 space-y-1">
              <p className="text-xs font-medium text-[#997437]">{item.distribution}</p>
              <p className="text-xs text-[#5B4336] leading-relaxed">{item.distNote}</p>
              {showTechDetails && (
                <p className="mt-1.5 font-mono text-[11px] text-[#2E1E17] bg-[#FAF7F2] border border-[#EAE3D5] rounded px-2.5 py-1.5 tabular-nums">
                  {item.tech}
                </p>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Full Simulated Period Roll-up */}
      <section className="bg-white border border-[#DFD7C8] rounded-lg overflow-hidden">
        <button
          type="button"
          onClick={() => setShowFullPeriod((v) => !v)}
          aria-expanded={showFullPeriod}
          className="w-full p-4 sm:p-5 flex items-center justify-between text-left hover:bg-[#FAF7F2] transition-colors"
        >
          <div>
            <h3 className="font-display text-base font-semibold text-[#163628]">
              Full Simulated Period Roll-Up (Trial #{trialRollup.trialNumber})
            </h3>
            <p className="text-xs text-[#735B4E]">
              Click any night row to inspect its step-by-step calculations above.
            </p>
          </div>
          {showFullPeriod ? (
            <ChevronUp className="w-4 h-4 text-[#735B4E]" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[#735B4E]" aria-hidden="true" />
          )}
        </button>

        {showFullPeriod && (
          <div className="overflow-x-auto border-t border-[#EAE3D5]">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-[#FAF7F2] border-b border-[#DFD7C8] text-[#5B4336]">
                  <th className="py-2 px-3 text-left font-semibold">Night</th>
                  <th className="py-2 px-3 text-left font-semibold">Day</th>
                  <th className="py-2 px-3 text-right font-semibold">Demand</th>
                  <th className="py-2 px-3 text-right font-semibold">Accepted</th>
                  <th className="py-2 px-3 text-right font-semibold">Cancel</th>
                  <th className="py-2 px-3 text-right font-semibold">Resale</th>
                  <th className="py-2 px-3 text-right font-semibold">No-Show</th>
                  <th className="py-2 px-3 text-right font-semibold">Occupied</th>
                  <th className="py-2 px-3 text-right font-semibold">Walks</th>
                  <th className="py-2 px-3 text-right font-semibold">Net Rev</th>
                  <th className="py-2 px-3 text-left font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE3D5] tabular-nums">
                {trialRollup.nights.map((n) => {
                  const selected = n.nightIndex === selectedNightIndex;
                  return (
                    <tr
                      key={n.nightNumber}
                      onClick={() => onSelectNight(n.nightIndex)}
                      className={`cursor-pointer transition-colors ${
                        selected
                          ? 'bg-[#163628]/10'
                          : n.isBreach
                          ? 'bg-[#B91C1C]/[0.05] hover:bg-[#B91C1C]/[0.09]'
                          : 'hover:bg-[#FAF7F2]'
                      }`}
                    >
                      <td className="py-2 px-3 font-mono font-medium text-[#2E1E17]">
                        {n.nightNumber}
                        {n.disruptionActiveTonight ? ' *' : ''}
                      </td>
                      <td className="py-2 px-3 text-[#5B4336]">
                        {n.weekday} {n.isWeekend ? '· WE' : ''}
                      </td>
                      <td className="py-2 px-3 text-right font-mono">{n.demand}</td>
                      <td className="py-2 px-3 text-right font-mono">{n.acceptedBookings}</td>
                      <td className="py-2 px-3 text-right font-mono">{n.cancellations}</td>
                      <td className="py-2 px-3 text-right font-mono">{n.resales}</td>
                      <td className="py-2 px-3 text-right font-mono">{n.noShows}</td>
                      <td className="py-2 px-3 text-right font-mono">{n.occupiedRooms}</td>
                      <td
                        className={`py-2 px-3 text-right font-mono font-semibold ${
                          n.walks > inputs.walkThreshold
                            ? 'text-[#B91C1C]'
                            : n.walks > 0
                            ? 'text-[#997437]'
                            : 'text-[#5B4336]'
                        }`}
                      >
                        {n.walks}
                      </td>
                      <td className="py-2 px-3 text-right font-mono">
                        {formatCurrency(n.netRevenue)}
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        {n.isBreach ? (
                          <span className="font-semibold text-[#B91C1C]">Breach</span>
                        ) : (
                          <span className="text-[#2A6048]">OK</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
