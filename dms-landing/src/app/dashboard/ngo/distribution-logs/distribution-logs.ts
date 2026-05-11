import { Component, inject, OnInit, NgZone } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatCardModule } from '@angular/material/card';
import { MatTableModule } from '@angular/material/table';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatChipsModule } from '@angular/material/chips';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { NgoService } from '../services/ngo.service';
import { GeocodingService } from '../../../shared/services/geocoding.service';

@Component({
    selector: 'app-distribution-logs',
    standalone: true,
    imports: [CommonModule, MatCardModule, MatTableModule, MatIconModule, MatProgressSpinnerModule, MatChipsModule],
    templateUrl: './distribution-logs.html',
    styleUrls: ['./distribution-logs.css']
})
export class DistributionLogsComponent implements OnInit {
    private ngoService = inject(NgoService);
    private http = inject(HttpClient);
    private ngZone = inject(NgZone);
    private geo = inject(GeocodingService);

    private apiUrl = 'http://localhost:5000/api';
    logs: any[] = [];
    loading = true;
    showAll = false;
    readonly PREVIEW_COUNT = 5;

    get visibleLogs() { return this.showAll ? this.logs : this.logs.slice(0, this.PREVIEW_COUNT); }
    get hasMore() { return this.logs.length > this.PREVIEW_COUNT; }
    displayedColumns = ['time', 'victim', 'location', 'packages', 'volunteer'];

    private getHeaders(): HttpHeaders {
        return new HttpHeaders().set('Authorization', `Bearer ${localStorage.getItem('dms_token')}`);
    }

    ngOnInit() {
        this.ngoService.getMyOrganization().subscribe({
            next: (res) => {
                this.ngZone.run(() => {
                    if (res.success) this.loadLogs(res.data._id);
                });
            },
            error: () => { this.ngZone.run(() => { this.loading = false; }); }
        });
    }

    loadLogs(orgId: string) {
        this.http.get<any>(`${this.apiUrl}/distribution/logs/${orgId}`, { headers: this.getHeaders() }).subscribe({
            next: (res) => {
                this.ngZone.run(() => {
                    if (res.success && res.data?.length) {
                        const raw = res.data;
                        const locObs: import('rxjs').Observable<string>[] = raw.map((log: any) =>
                            log.location
                                ? this.geo.reverseGeocode(log.location).pipe(catchError(() => of(log.location as string)))
                                : of('')
                        );
                        forkJoin(locObs).subscribe((names: string[]) => {
                            this.ngZone.run(() => {
                                this.logs = raw.map((log: any, i: number) => ({ ...log, locationDisplay: names[i] }));
                                this.loading = false;
                            });
                        });
                    } else {
                        this.logs = [];
                        this.loading = false;
                    }
                });
            },
            error: () => { this.ngZone.run(() => { this.loading = false; }); }
        });
    }
}
