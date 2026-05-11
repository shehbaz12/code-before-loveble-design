import { Component, OnInit, inject, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatCardModule } from '@angular/material/card';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatChipsModule } from '@angular/material/chips';
import { MatSelectModule } from '@angular/material/select';
import { MatFormFieldModule } from '@angular/material/form-field';
import { FormsModule } from '@angular/forms';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { AdminDataService } from '../services/admin-data.service';
import { Disaster } from '../models/admin.models';
import { GeocodingService } from '../../shared/services/geocoding.service';

// Extended disaster with pre-resolved display names
interface DisasterDisplay extends Disaster {
    nameDisplay: string;
    regionDisplays: string[];
}

@Component({
  selector: 'app-disasters',
  standalone: true,
  imports: [
    CommonModule,
    MatCardModule,
    MatButtonModule,
    MatIconModule,
    MatChipsModule,
    MatSelectModule,
    MatFormFieldModule,
    FormsModule
  ],
  templateUrl: './disasters.html',
  styleUrls: ['./disasters.css']
})
export class DisastersComponent implements OnInit {
  private adminService = inject(AdminDataService);
  private geo = inject(GeocodingService);
  private cdr = inject(ChangeDetectorRef);

  disasters: DisasterDisplay[] = [];
  filteredDisasters: DisasterDisplay[] = [];
  loading = true;
  showAll = false;
  readonly PREVIEW_COUNT = 6;

  get visibleDisasters() { return this.showAll ? this.filteredDisasters : this.filteredDisasters.slice(0, this.PREVIEW_COUNT); }
  get hasMore() { return this.filteredDisasters.length > this.PREVIEW_COUNT; }

  // Filters
  selectedType: string = 'all';
  selectedSeverity: string = 'all';
  selectedStatus: string = 'all';

  ngOnInit() {
    this.loadDisasters();
  }

  private loadDisasters() {
    this.adminService.getDisasters().subscribe(disasters => {
      // Pre-resolve all location names before rendering
      const resolvers = disasters.map(d => {
        const nameObs = this.geo.reverseGeocode(d.name).pipe(catchError(() => of(d.name)));
        const regionObs = (d.affectedRegions || []).map((r: string) =>
          this.geo.reverseGeocode(r).pipe(catchError(() => of(r)))
        );
        return forkJoin({ name: nameObs, regions: regionObs.length ? forkJoin(regionObs) : of([]) });
      });

      if (resolvers.length === 0) {
        this.disasters = [];
        this.applyFilters();
        this.loading = false;
        this.cdr.markForCheck();
        return;
      }

      forkJoin(resolvers).subscribe(results => {
        this.disasters = disasters.map((d, i) => ({
          ...d,
          nameDisplay: results[i].name,
          regionDisplays: results[i].regions as string[]
        }));
        this.applyFilters();
        this.loading = false;
        this.cdr.markForCheck();
      });
    });
  }

  applyFilters() {
    this.filteredDisasters = this.disasters.filter(disaster => {
      const typeMatch = this.selectedType === 'all' || disaster.type === this.selectedType;
      const severityMatch = this.selectedSeverity === 'all' || disaster.severity === this.selectedSeverity;
      const statusMatch = this.selectedStatus === 'all' || disaster.status === this.selectedStatus;
      return typeMatch && severityMatch && statusMatch;
    });
    this.showAll = false;
  }

  getDisasterIcon(type: string): string {
    const icons: Record<string, string> = {
      flood: 'water',
      fire: 'local_fire_department',
      earthquake: 'landscape',
      landslide: 'terrain',
      cyclone: 'cyclone',
      accident: 'car_crash'
    };
    return icons[type] || 'warning';
  }

  getDisasterColor(type: string): string {
    const colors: Record<string, string> = {
      flood: '#3b82f6',
      fire: '#ef4444',
      earthquake: '#f97316',
      landslide: '#92400e',
      cyclone: '#a855f7',
      accident: '#eab308'
    };
    return colors[type] || '#64748b';
  }

  getSeverityColor(severity: string): string {
    const colors: Record<string, string> = {
      low: 'primary',
      medium: 'warn',
      high: 'warn',
      critical: 'accent'
    };
    return colors[severity] || '';
  }

  getStatusColor(status: string): string {
    return status === 'active' ? 'warn' : '';
  }

  formatDate(date: Date): string {
    return new Date(date).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }
}
