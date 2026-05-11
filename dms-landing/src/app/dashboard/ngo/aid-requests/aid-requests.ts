import { Component, inject, OnInit, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatCardModule } from '@angular/material/card';
import { MatTableModule } from '@angular/material/table';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatChipsModule } from '@angular/material/chips';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { NgoService } from '../services/ngo.service';
import { GeocodingService } from '../../../shared/services/geocoding.service';
import { MapPreviewDialogComponent } from '../../../shared/components/map-preview-dialog/map-preview-dialog';

interface AidRequest {
    _id: string;
    victimName: string;
    victimCNIC: string;
    victimPhone: string;
    location: string;
    locationDisplay: string;
    coordinates?: { latitude: number; longitude: number; };
    packagesNeeded: Array<{ category: string; packageName: string; quantity: number; }>;
    urgency: string;
    peopleCount: number;
    status: string;
    createdAt: string;
}

type FilterTab = 'all' | 'approved' | 'in_progress' | 'fulfilled';

@Component({
    selector: 'app-aid-requests',
    standalone: true,
    imports: [
        CommonModule,
        MatCardModule,
        MatTableModule,
        MatButtonModule,
        MatIconModule,
        MatChipsModule,
        MatProgressSpinnerModule,
        MatTooltipModule,
        MatDialogModule
    ],
    templateUrl: './aid-requests.html',
    styleUrls: ['./aid-requests.css']
})
export class AidRequestsComponent implements OnInit {
    ngoService = inject(NgoService);
    snackBar = inject(MatSnackBar);
    dialog = inject(MatDialog);
    private geo = inject(GeocodingService);
    private cdr = inject(ChangeDetectorRef);

    requests: AidRequest[] = [];
    loading = true;
    ngoId: string | null = null;

    // Filter & expand state
    activeFilter: FilterTab = 'all';
    showAll = false;
    readonly PREVIEW_COUNT = 4;

    displayedColumns = ['victim', 'location', 'packages', 'people', 'urgency', 'status', 'actions'];

    readonly tabs: { key: FilterTab; label: string; icon: string }[] = [
        { key: 'all',         label: 'All',         icon: 'list'            },
        { key: 'approved',    label: 'New',         icon: 'new_releases'    },
        { key: 'in_progress', label: 'In Progress', icon: 'pending_actions' },
        { key: 'fulfilled',   label: 'Completed',   icon: 'check_circle'    },
    ];

    ngOnInit() {
        this.loadAidRequests();
    }

    loadAidRequests() {
        this.loading = true;
        this.ngoService.getMyOrganization().subscribe({
            next: (response) => {
                if (response.success && response.data) {
                    this.ngoId = response.data._id;
                    if (!this.ngoId) { this.loading = false; return; }

                    this.ngoService.getAidRequests(this.ngoId).subscribe({
                        next: (requestsResponse) => {
                            if (requestsResponse.success) {
                                const raw: AidRequest[] = requestsResponse.data;
                                if (raw.length === 0) { this.requests = []; this.loading = false; return; }

                                const locObs = raw.map(r =>
                                    this.geo.reverseGeocode(r.location).pipe(catchError(() => of(r.location)))
                                );
                                forkJoin(locObs).subscribe(names => {
                                    this.requests = raw.map((r, i) => ({ ...r, locationDisplay: names[i] }));
                                    this.loading = false;
                                    this.cdr.markForCheck();
                                });
                            } else {
                                this.loading = false;
                                this.cdr.markForCheck();
                            }
                        },
                        error: () => { this.loading = false; this.cdr.markForCheck(); }
                    });
                }
            },
            error: () => { this.loading = false; this.cdr.markForCheck(); }
        });
    }

    // ── Filter helpers ──────────────────────────────────────────────────────

    setFilter(tab: FilterTab) {
        this.activeFilter = tab;
        this.showAll = false;
    }

    get filteredRequests(): AidRequest[] {
        if (this.activeFilter === 'all') return this.requests;
        return this.requests.filter(r => r.status?.toLowerCase() === this.activeFilter);
    }

    get visibleRequests(): AidRequest[] {
        const list = this.filteredRequests;
        return this.showAll ? list : list.slice(0, this.PREVIEW_COUNT);
    }

    get hasMore(): boolean {
        return this.filteredRequests.length > this.PREVIEW_COUNT;
    }

    countFor(tab: FilterTab): number {
        if (tab === 'all') return this.requests.length;
        return this.requests.filter(r => r.status?.toLowerCase() === tab).length;
    }

    // ── Display helpers ─────────────────────────────────────────────────────

    getPackagesList(request: AidRequest): string {
        if (!request.packagesNeeded?.length) return 'No packages specified';
        return request.packagesNeeded.map(p => `${p.quantity}x ${p.packageName}`).join(', ');
    }

    getUrgencyColor(urgency: string): string {
        switch (urgency?.toLowerCase()) {
            case 'critical': return 'critical';
            case 'high':     return 'high';
            case 'medium':   return 'medium';
            case 'low':      return 'low';
            default:         return 'medium';
        }
    }

    getStatusColor(status: string): string {
        switch (status?.toLowerCase()) {
            case 'pending':     return 'warn';
            case 'approved':    return 'accent';
            case 'in_progress': return 'primary';
            case 'fulfilled':   return 'primary';
            default:            return 'primary';
        }
    }

    // ── Actions ─────────────────────────────────────────────────────────────

    createDistributionTask(request: AidRequest) {
        if (!request._id) return;
        if (confirm(`Create a distribution task for ${request.victimName}?`)) {
            this.ngoService.createDistributionTask(request._id).subscribe({
                next: (response) => {
                    if (response.success) {
                        request.status = 'in_progress';
                        this.snackBar.open('Task created! Assign it to a volunteer.', 'Close', { duration: 4000 });
                        this.cdr.markForCheck();
                    }
                },
                error: () => this.snackBar.open('Error creating task', 'Close', { duration: 3000 })
            });
        }
    }

    markFulfilled(request: AidRequest) {
        if (!request._id) return;
        this.ngoService.updateAidRequestStatus(request._id, 'fulfilled').subscribe({
            next: (response) => {
                if (response.success) {
                    request.status = 'fulfilled';
                    this.snackBar.open('Marked as fulfilled', 'Close', { duration: 3000 });
                    this.cdr.markForCheck();
                }
            },
            error: () => this.snackBar.open('Error updating status', 'Close', { duration: 3000 })
        });
    }

    viewOnMap(request: AidRequest) {
        if (request.coordinates) {
            this.dialog.open(MapPreviewDialogComponent, {
                width: '640px',
                maxWidth: '95vw',
                data: {
                    lat: request.coordinates.latitude,
                    lng: request.coordinates.longitude,
                    label: request.location,
                    title: `${request.victimName}'s Location`
                }
            });
        } else {
            this.snackBar.open('Location coordinates not available', 'Close', { duration: 3000 });
        }
    }
}
