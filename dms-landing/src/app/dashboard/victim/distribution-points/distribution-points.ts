import { Component, OnInit, OnDestroy, inject, AfterViewInit, NgZone } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatChipsModule } from '@angular/material/chips';
import { HttpClient, HttpHeaders } from '@angular/common/http';

interface DistributionPoint {
    _id: string;
    location: string;
    coordinates?: { latitude: number; longitude: number };
    shiftStart: Date;
    shiftEnd: Date;
    status: string;
    totalDistributions: number;
    notes?: string;
    organization?: { name: string; contact?: any };
}

@Component({
    selector: 'app-distribution-points',
    standalone: true,
    imports: [CommonModule, MatCardModule, MatIconModule, MatButtonModule, MatProgressSpinnerModule, MatChipsModule],
    template: `
<div class="points-page">
    <div class="page-header">
        <div>
            <h1>Aid Distribution Points</h1>
            <p class="subtitle">Active distribution centers near you</p>
        </div>
        <button mat-icon-button (click)="loadPoints()" [disabled]="loading" title="Refresh">
            <mat-icon>refresh</mat-icon>
        </button>
    </div>

    <div *ngIf="loading" class="loading-state">
        <mat-spinner diameter="36"></mat-spinner>
        <p>Finding distribution points...</p>
    </div>

    <ng-container *ngIf="!loading">
        <!-- Map -->
        <div class="map-wrapper">
            <div id="aid-points-map" class="map-container"></div>
            <div class="map-legend">
                <span class="legend-item"><span class="dot active"></span> Active Now</span>
                <span class="legend-item"><span class="dot scheduled"></span> Upcoming</span>
            </div>
        </div>

        <!-- Points List -->
        <div *ngIf="points.length === 0" class="empty-state">
            <mat-icon>store_mall_directory</mat-icon>
            <p>No active distribution points right now</p>
            <small>Check back later — NGOs update their schedules regularly</small>
        </div>

        <div class="points-list" *ngIf="points.length > 0">
            <h2 class="section-label">{{ points.length }} Distribution Point{{ points.length !== 1 ? 's' : '' }}</h2>
            <mat-card *ngFor="let p of points" class="point-card" (click)="focusPoint(p)">
                <div class="point-header">
                    <div class="point-icon" [class.active]="p.status === 'active'">
                        <mat-icon>store</mat-icon>
                    </div>
                    <div class="point-info">
                        <h3>{{ p.location }}</h3>
                        <p class="org-name" *ngIf="p.organization">{{ p.organization.name }}</p>
                    </div>
                    <span class="status-badge" [class.active]="p.status === 'active'">
                        {{ p.status === 'active' ? 'Open Now' : 'Upcoming' }}
                    </span>
                </div>
                <div class="point-meta">
                    <span><mat-icon>schedule</mat-icon> {{ formatTime(p.shiftStart) }} – {{ formatTime(p.shiftEnd) }}</span>
                    <span *ngIf="p.totalDistributions > 0"><mat-icon>people</mat-icon> {{ p.totalDistributions }} served</span>
                </div>
                <p class="point-notes" *ngIf="p.notes">{{ p.notes }}</p>
            </mat-card>
        </div>
    </ng-container>
</div>
    `,
    styles: [`
.points-page { padding: 28px 32px; max-width: 900px; margin: 0 auto; }
.page-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 20px; }
.page-header h1 { font-size: 1.75rem; font-weight: 700; color: #0f172a; margin: 0; }
.subtitle { color: #64748b; font-size: 0.9rem; margin: 4px 0 0 0; }
.loading-state { display: flex; flex-direction: column; align-items: center; padding: 60px; gap: 16px; color: #64748b; }
.map-wrapper { position: relative; margin-bottom: 24px; border-radius: 14px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.1); }
.map-container { width: 100%; height: 380px; }
.map-legend { position: absolute; bottom: 12px; left: 12px; background: white; padding: 8px 12px; border-radius: 8px; display: flex; gap: 14px; font-size: 0.8rem; box-shadow: 0 2px 8px rgba(0,0,0,0.15); }
.legend-item { display: flex; align-items: center; gap: 6px; color: #475569; }
.dot { width: 10px; height: 10px; border-radius: 50%; display: inline-block; }
.dot.active { background: #10b981; }
.dot.scheduled { background: #f59e0b; }
.section-label { font-size: 0.8rem; font-weight: 700; color: #94a3b8; text-transform: uppercase; letter-spacing: 0.8px; margin: 0 0 14px 0; }
.points-list { display: flex; flex-direction: column; gap: 12px; }
.point-card { border-radius: 12px !important; padding: 16px !important; cursor: pointer; transition: transform 0.15s, box-shadow 0.15s; box-shadow: 0 1px 3px rgba(0,0,0,0.06) !important; }
.point-card:hover { transform: translateY(-2px); box-shadow: 0 4px 12px rgba(0,0,0,0.1) !important; }
.point-header { display: flex; align-items: flex-start; gap: 12px; margin-bottom: 10px; }
.point-icon { width: 40px; height: 40px; border-radius: 10px; background: #f1f5f9; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.point-icon.active { background: #d1fae5; color: #059669; }
.point-icon mat-icon { font-size: 20px; width: 20px; height: 20px; color: #64748b; }
.point-info { flex: 1; }
.point-info h3 { margin: 0 0 2px 0; font-size: 0.95rem; font-weight: 600; color: #1e293b; }
.org-name { margin: 0; font-size: 0.8rem; color: #64748b; }
.status-badge { padding: 3px 10px; border-radius: 20px; font-size: 0.7rem; font-weight: 700; background: #fef3c7; color: #d97706; white-space: nowrap; }
.status-badge.active { background: #d1fae5; color: #059669; }
.point-meta { display: flex; gap: 16px; font-size: 0.8rem; color: #64748b; flex-wrap: wrap; }
.point-meta span { display: flex; align-items: center; gap: 4px; }
.point-meta mat-icon { font-size: 14px; width: 14px; height: 14px; }
.point-notes { margin: 8px 0 0 0; font-size: 0.85rem; color: #475569; font-style: italic; }
.empty-state { text-align: center; padding: 60px 20px; color: #94a3b8; background: white; border-radius: 14px; border: 2px dashed #e2e8f0; }
.empty-state mat-icon { font-size: 56px; width: 56px; height: 56px; margin-bottom: 12px; display: block; margin-left: auto; margin-right: auto; opacity: 0.3; }
.empty-state p { font-size: 1rem; font-weight: 500; margin: 0 0 6px 0; color: #64748b; }
.empty-state small { font-size: 0.85rem; }
@media (max-width: 768px) { .points-page { padding: 16px; } .map-container { height: 280px; } }
    `]
})
export class DistributionPointsComponent implements OnInit, AfterViewInit, OnDestroy {
    private http = inject(HttpClient);
    private ngZone = inject(NgZone);
    private apiUrl = 'http://localhost:5000/api';

    points: DistributionPoint[] = [];
    loading = true;
    private map: any = null;
    private markers: any[] = [];
    private L: any = null;

    private getHeaders(): HttpHeaders {
        const token = localStorage.getItem('dms_token');
        return new HttpHeaders().set('Authorization', `Bearer ${token}`);
    }

    ngOnInit() {
        this.loadPoints();
    }

    ngAfterViewInit() {
        this.initMap();
    }

    ngOnDestroy() {
        if (this.map) {
            this.map.remove();
            this.map = null;
        }
    }

    private async initMap() {
        try {
            this.L = await import('leaflet');
            const L = this.L;

            // Fix default icon paths
            delete (L.Icon.Default.prototype as any)._getIconUrl;
            L.Icon.Default.mergeOptions({
                iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
                iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
                shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
            });

            this.ngZone.runOutsideAngular(() => {
                this.map = L.map('aid-points-map', { zoomControl: true }).setView([30.3753, 69.3451], 6);
                L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
                    attribution: '© OpenStreetMap contributors'
                }).addTo(this.map);
            });

            // If points already loaded, add markers
            if (this.points.length > 0) {
                this.addMarkersAndFit();
            }
        } catch (e) {
            console.error('Map init error:', e);
        }
    }

    loadPoints() {
        this.loading = true;
        this.http.get<any>(`${this.apiUrl}/distribution/shifts/active-all`).subscribe({
            next: (res) => {
                this.ngZone.run(() => {
                    if (res.success) {
                        this.points = res.data;
                        if (this.map && this.points.length > 0) {
                            this.addMarkersAndFit();
                        }
                    }
                    this.loading = false;
                });
            },
            error: () => {
                this.ngZone.run(() => { this.loading = false; });
            }
        });
    }

    private addMarkersAndFit() {
        if (!this.map || !this.L) return;
        const L = this.L;

        // Clear existing markers
        this.markers.forEach(m => m.remove());
        this.markers = [];

        const bounds: [number, number][] = [];

        this.points.forEach(point => {
            const lat = point.coordinates?.latitude;
            const lng = point.coordinates?.longitude;
            if (!lat || !lng) return;

            const isActive = point.status === 'active';
            const color = isActive ? '#10b981' : '#f59e0b';

            const icon = L.divIcon({
                className: '',
                html: `<div style="
                    width:36px;height:36px;border-radius:50%;
                    background:${color};border:3px solid white;
                    box-shadow:0 2px 8px rgba(0,0,0,0.3);
                    display:flex;align-items:center;justify-content:center;
                    font-size:16px;color:white;
                ">🏪</div>`,
                iconSize: [36, 36],
                iconAnchor: [18, 18],
                popupAnchor: [0, -20]
            });

            const orgName = point.organization?.name || 'NGO';
            const popup = `
                <div style="min-width:200px;font-family:Inter,sans-serif;">
                    <div style="font-weight:700;font-size:14px;margin-bottom:4px;">${point.location}</div>
                    <div style="font-size:12px;color:#64748b;margin-bottom:8px;">${orgName}</div>
                    <div style="display:inline-block;padding:2px 8px;border-radius:12px;font-size:11px;font-weight:700;
                        background:${isActive ? '#d1fae5' : '#fef3c7'};
                        color:${isActive ? '#059669' : '#d97706'};">
                        ${isActive ? '🟢 Open Now' : '🟡 Upcoming'}
                    </div>
                    <div style="margin-top:8px;font-size:12px;color:#475569;">
                        ⏰ ${this.formatTime(point.shiftStart)} – ${this.formatTime(point.shiftEnd)}
                    </div>
                    ${point.notes ? `<div style="margin-top:6px;font-size:12px;color:#64748b;font-style:italic;">${point.notes}</div>` : ''}
                </div>
            `;

            this.ngZone.runOutsideAngular(() => {
                const marker = L.marker([lat, lng], { icon })
                    .addTo(this.map)
                    .bindPopup(popup);
                this.markers.push(marker);
            });

            bounds.push([lat, lng]);
        });

        // Fit map to show all markers
        if (bounds.length > 0) {
            this.ngZone.runOutsideAngular(() => {
                if (bounds.length === 1) {
                    this.map.setView(bounds[0], 13);
                } else {
                    this.map.fitBounds(bounds, { padding: [40, 40] });
                }
            });
        }
    }

    focusPoint(point: DistributionPoint) {
        const lat = point.coordinates?.latitude;
        const lng = point.coordinates?.longitude;
        if (!lat || !lng || !this.map) return;

        this.ngZone.runOutsideAngular(() => {
            this.map.setView([lat, lng], 15, { animate: true });
            // Open popup for this marker
            const marker = this.markers.find(m => {
                const pos = m.getLatLng();
                return Math.abs(pos.lat - lat) < 0.0001 && Math.abs(pos.lng - lng) < 0.0001;
            });
            if (marker) marker.openPopup();
        });
    }

    formatTime(date: Date): string {
        return new Date(date).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
    }
}
