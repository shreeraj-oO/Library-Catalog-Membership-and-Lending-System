package com.library.repository;

import com.library.entity.Reservation;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface ReservationRepository extends JpaRepository<Reservation, Long> {
    boolean existsByBookBookIdAndMemberMemberIdAndReservationStatus(
            Long bookId, Long memberId, Reservation.ReservationStatus status);
    boolean existsByBookBookIdAndMemberMemberIdAndReservationStatusAndReservationIdNot(
            Long bookId, Long memberId, Reservation.ReservationStatus status, Long reservationId);
    boolean existsByBookBookId(Long bookId);
    boolean existsByMemberMemberId(Long memberId);
    boolean existsByMemberMemberIdAndReservationStatus(
            Long memberId, Reservation.ReservationStatus status);
    List<Reservation> findByBookBookId(Long bookId);
    List<Reservation> findByMemberMemberId(Long memberId);
    List<Reservation> findByReservationStatus(Reservation.ReservationStatus status);
}
