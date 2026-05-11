import { Component, inject, OnInit, NgZone } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatCardModule } from '@angular/material/card';
import { MatListModule } from '@angular/material/list';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { VolunteerService, VolunteerStats } from '../services/volunteer.service';

@Component({
    selector: 'app-activity-log',
    standalone: true,
    imports: [CommonModule, MatCardModule, MatListModule, MatIconModule, MatProgressBarModule, MatProgressSpinnerModule],
    templateUrl: './activity-log.html',
    styleUrls: ['./activity-log.css']
})
export class ActivityLogComponent implements OnInit {
    private volunteerService = inject(VolunteerService);
    private http = inject(HttpClient);
    private ngZone = inject(NgZone);
    private apiUrl = 'http://localhost:5000/api';

    stats: VolunteerStats = { hoursServed: 0, tasksCompleted: 0, distributionsAssisted: 0, currentStreak: 0 };
    completedTasks: any[] = [];
    loading = true;
    showAll = false;
    readonly PREVIEW_COUNT = 4;

    get visibleTasks() { return this.showAll ? this.completedTasks : this.completedTasks.slice(0, this.PREVIEW_COUNT); }
    get hasMore() { return this.completedTasks.length > this.PREVIEW_COUNT; }

    private getHeaders(): HttpHeaders {
        return new HttpHeaders().set('Authorization', `Bearer ${localStorage.getItem('dms_token')}`);
    }

    ngOnInit() {
        // Get volunteer profile to get ID
        this.http.get<any>(`${this.apiUrl}/volunteers/me`, { headers: this.getHeaders() }).subscribe({
            next: (res) => {
                this.ngZone.run(() => {
                    if (res.success) {
                        const volunteerId = res.data._id;
                        this.volunteerService.loadStats(volunteerId);
                        this.volunteerService.getMyTasks(volunteerId).subscribe();
                    }
                    this.loading = false;
                });
            },
            error: () => { this.ngZone.run(() => { this.loading = false; }); }
        });

        this.volunteerService.stats$.subscribe(s => {
            this.ngZone.run(() => { this.stats = s; });
        });

        this.volunteerService.tasks$.subscribe(tasks => {
            this.ngZone.run(() => {
                this.completedTasks = tasks.filter(t => t.status === 'completed');
            });
        });
    }
}
