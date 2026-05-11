import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, of, Subject } from 'rxjs';
import { map, catchError, share } from 'rxjs/operators';
import { environment } from '../../../environments/environment';

@Injectable({ providedIn: 'root' })
export class GeocodingService {
    private http = inject(HttpClient);

    // Resolved name cache (key → place name)
    private cache = new Map<string, string>();

    // In-flight observable cache (key → shared Observable) — prevents duplicate HTTP calls
    private inflight = new Map<string, Observable<string>>();

    // Batch queue: pending requests waiting to be sent together
    private batchQueue: Array<{ key: string; lat: number; lng: number; subject: Subject<string> }> = [];
    private batchTimer: any = null;
    private readonly BATCH_DELAY_MS = 50; // collect requests for 50ms then send as one batch

    private apiBase = environment.apiUrl;

    reverseGeocode(locationStr: string): Observable<string> {
        if (!locationStr) return of('Unknown');

        const trimmed = locationStr.trim();
        if (!this.isCoordinates(trimmed)) return of(trimmed);

        const coords = this.parseCoords(trimmed);
        if (!coords) return of(trimmed);

        const key = `${coords.lat.toFixed(5)},${coords.lng.toFixed(5)}`;

        // 1. Already resolved → return immediately
        if (this.cache.has(key)) return of(this.cache.get(key)!);

        // 2. Already in-flight → reuse the same observable
        if (this.inflight.has(key)) return this.inflight.get(key)!;

        // 3. Queue for batching
        const subject = new Subject<string>();
        const obs$ = subject.asObservable().pipe(share());
        this.inflight.set(key, obs$);

        this.batchQueue.push({ key, lat: coords.lat, lng: coords.lng, subject });

        // Schedule batch flush
        if (!this.batchTimer) {
            this.batchTimer = setTimeout(() => this.flushBatch(), this.BATCH_DELAY_MS);
        }

        return obs$;
    }

    private flushBatch() {
        this.batchTimer = null;
        if (this.batchQueue.length === 0) return;

        const batch = this.batchQueue.splice(0);

        // Build payload — deduplicate by key
        const seen = new Set<string>();
        const coords = batch
            .filter(item => { if (seen.has(item.key)) return false; seen.add(item.key); return true; })
            .map(item => ({ id: item.key, lat: item.lat, lng: item.lng }));

        this.http.post<any>(`${this.apiBase}/map/reverse-geocode-batch`, { coords }).pipe(
            map(res => res.results || {}),
            catchError(() => of({}))
        ).subscribe(results => {
            batch.forEach(item => {
                const name = results[item.key] || `${item.lat.toFixed(4)}, ${item.lng.toFixed(4)}`;
                this.cache.set(item.key, name);
                this.inflight.delete(item.key);
                item.subject.next(name);
                item.subject.complete();
            });
        });
    }

    isCoordinates(str: string): boolean {
        if (!str) return false;
        return /^-?\d+\.\d+/.test(str.trim());
    }

    private parseCoords(str: string): { lat: number; lng: number } | null {
        const two = str.match(/(-?\d+\.\d+)[,\s]+(-?\d+\.\d+)/);
        if (two) {
            const a = parseFloat(two[1]), b = parseFloat(two[2]);
            if (Math.abs(a) <= 90 && Math.abs(b) <= 180) return { lat: a, lng: b };
            if (Math.abs(b) <= 90 && Math.abs(a) <= 180) return { lat: b, lng: a };
        }
        return null;
    }
}
