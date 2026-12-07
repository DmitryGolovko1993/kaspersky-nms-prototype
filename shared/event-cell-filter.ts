import type { EventFilters, NmsEvent } from './types.js';
import { applyFilterField, type FilterField } from './filter-controls.js';

export type EventCellField = 'timestamp' | 'deviceId' | 'type' | 'source' | 'destination' | 'application' | 'result' | 'severity' | 'ruleId';
const fields: Record<EventCellField, FilterField> = {
  timestamp:'period', deviceId:'deviceIds', type:'types', source:'source', destination:'destination',
  application:'applications', result:'results', severity:'severities', ruleId:'ruleIds'
};
export function eventCellCondition(event:NmsEvent, cell:EventCellField) {
  const field = fields[cell];
  if(cell==='timestamp') {
    const start = Math.floor(Date.parse(event.timestamp)/1000)*1000;
    return {field,value:{from:new Date(start).toISOString(),to:new Date(start+1000).toISOString()}};
  }
  return {field,value:cell==='severity' ? event.severity || 'none' : String(event[cell])};
}
export function applyEventCellFilter(filters:EventFilters,event:NmsEvent,cell:EventCellField) {
  const {field,value} = eventCellCondition(event,cell);
  if(typeof value !== 'string') return applyFilterField(filters,field,value);
  if(field==='source'||field==='destination') return applyFilterField(filters,field,value);
  const previous = filters[field as keyof EventFilters];
  return applyFilterField(filters,field,[...new Set([...(Array.isArray(previous)?previous:[]),value])]);
}
