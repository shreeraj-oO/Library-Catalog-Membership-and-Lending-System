package com.library.repository;

import com.library.entity.Reservation;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface ReservationRepository extends JpaRepository<Reservation, Long> {
    boolean existsByBookBookIdAndMemberMemberIdAndReservationStatus(
            Long bookId, Long memberId, Reservation.ReservationStatus status);
    boolean existsByBookBookId(Long bookId);
    List<Reservation> findByBookBookId(Long bookId);
    List<Reservation> findByMemberMemberId(Long memberId);
    List<Reservation> findByReservationStatus(Reservation.ReservationStatus status);
}
